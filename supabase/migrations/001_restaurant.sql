begin;
create schema if not exists private;
create type public.order_status as enum ('Pendiente','Confirmado','En preparación','Listo para recoger','En camino','Entregado','Cancelado');

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  role text not null check (role = 'admin')
);
create function public.is_admin() returns boolean language sql stable security definer
set search_path = '' as $$
  select exists(select 1 from public.profiles where id = (select auth.uid()) and role = 'admin')
$$;

create table public.categories (
  id text primary key default gen_random_uuid()::text,
  name text unique not null check(length(trim(name)) between 1 and 100),
  position integer not null default 0
);
create table public.products (
  id text primary key default gen_random_uuid()::text,
  category_id text not null references public.categories,
  name text not null check(length(trim(name)) between 1 and 120),
  description text not null default '' check(length(description)<=2000),
  price numeric(10,2) check(price>0), image text not null check(length(trim(image))>0),
  available boolean not null default true, position integer not null default 0
);
create index products_category_idx on public.products(category_id,position);
create table public.restaurant_settings (
  id integer primary key check(id=1), name text not null check(length(trim(name)) between 1 and 100),
  logo text not null, whatsapp text not null default '' check(whatsapp='' or whatsapp ~ '^[1-9][0-9]{7,14}$'),
  hours text not null default '', info text not null default '',
  pickup boolean not null default true, delivery boolean not null default false, accepting boolean not null default false,
  check(not accepting or (whatsapp<>'' and (pickup or delivery)))
);
create table public.delivery_zones (
  id text primary key default gen_random_uuid()::text, name text not null unique check(length(trim(name)) between 1 and 120),
  fee numeric(10,2) not null check(fee>=0), active boolean not null default true
);
create table public.orders (
  id uuid primary key default gen_random_uuid(), request_id uuid not null unique,
  request_body jsonb not null, created_at timestamptz not null default now(),
  customer text not null, phone text not null, address text not null, method text not null check(method in ('pickup','delivery')),
  zone_name text not null, notes text not null, whatsapp text not null, restaurant text not null,
  subtotal numeric(14,2) not null check(subtotal>0), fee numeric(10,2) not null check(fee>=0),
  total numeric(14,2) generated always as (subtotal+fee) stored,
  status public.order_status not null default 'Pendiente'
);
create index orders_date_idx on public.orders(created_at desc);
create index orders_phone_idx on public.orders(phone,created_at desc);
create table public.order_items (
  id bigint generated always as identity primary key, order_id uuid not null references public.orders,
  product_id text references public.products on delete set null, name text not null,
  quantity integer not null check(quantity between 1 and 99), price numeric(10,2) not null check(price>0),
  subtotal numeric(14,2) generated always as (quantity*price) stored
);
create index order_items_parent on public.order_items(order_id);
create index order_items_product on public.order_items(product_id);
create table public.order_history (
  id bigint generated always as identity primary key, order_id uuid not null references public.orders,
  status public.order_status not null, changed_at timestamptz not null default now(), changed_by uuid
);
create index history_parent on public.order_history(order_id,changed_at);
create function private.record_status() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' or new.status is distinct from old.status then
    insert into public.order_history(order_id,status,changed_by) values(new.id,new.status,auth.uid());
  end if;
  return new;
end $$;
create trigger order_status_history after insert or update of status on public.orders for each row execute function private.record_status();

do $$
declare t text;
begin
  foreach t in array array['profiles','categories','products','restaurant_settings','delivery_zones','orders','order_items','order_history'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon, authenticated, public',t);
  end loop;
  foreach t in array array['categories','products','restaurant_settings','delivery_zones'] loop
    execute format('grant select on public.%I to anon, authenticated',t);
    execute format('create policy catalog_read on public.%I for select to anon, authenticated using (true)',t);
    execute format('create policy admin_write on public.%I for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))',t);
  end loop;
  foreach t in array array['orders','order_items','order_history','profiles'] loop
    execute format('grant select on public.%I to authenticated',t);
    execute format('create policy admin_read on public.%I for select to authenticated using ((select public.is_admin()))',t);
  end loop;
end $$;
grant insert,update,delete on public.categories,public.products,public.delivery_zones to authenticated;
grant update on public.restaurant_settings to authenticated;
grant update(status) on public.orders to authenticated;
create policy admin_status on public.orders for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- Only this transaction creates a ticket and its immutable price snapshots.
create function public.place_order(request_key uuid, payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  ticket public.orders; cfg public.restaurant_settings; zone public.delivery_zones; product public.products;
  item jsonb; lines jsonb := '[]'; amount numeric := 0; qty integer;
  buyer text := trim(payload->>'customer'); tel text := payload->>'phone';
  mode text := payload->>'method'; addr text := trim(coalesce(payload->>'address','')); memo text := coalesce(payload->>'notes','');
begin
  if request_key is null or payload is null or pg_column_size(payload)>32000 then raise exception 'Solicitud inválida'; end if;
  perform pg_advisory_xact_lock(hashtextextended(request_key::text,0));
  select * into ticket from public.orders where request_id=request_key;
  if found then
    if ticket.request_body is distinct from payload then raise exception 'Solicitud distinta para el mismo identificador'; end if;
  else
    if coalesce(length(buyer),0) not between 2 and 100 or coalesce(tel,'') !~ '^[0-9]{8,15}$'
       or coalesce(mode,'') not in ('pickup','delivery') or length(memo)>500 or length(addr)>300
       or (mode='delivery' and length(addr)<5) then raise exception 'Revisa los datos de contacto y entrega'; end if;
    if jsonb_typeof(payload->'items') is distinct from 'array' then raise exception 'Carrito inválido'; end if;
    if jsonb_array_length(payload->'items') not between 1 and 60 then raise exception 'Carrito inválido'; end if;
    select * into strict cfg from public.restaurant_settings where id=1 for share;
    if not cfg.accepting or (mode='pickup' and not cfg.pickup) or (mode='delivery' and not cfg.delivery)
       then raise exception 'El restaurante no admite este método de pedido'; end if;
    if mode='delivery' then
      select * into zone from public.delivery_zones where id=payload->>'zone_id' and active for share;
      if not found then raise exception 'Zona de entrega no disponible'; end if;
    end if;
    if (payload->>'fee')::numeric is distinct from coalesce(zone.fee,0) then raise exception 'La tarifa cambió. Revisa el pedido'; end if;
    perform pg_advisory_xact_lock(hashtextextended(tel,1));
    if (select count(*) from public.orders where phone=tel and created_at>now()-interval '10 minutes')>=5
      then raise exception 'Demasiados pedidos recientes para este teléfono'; end if;
    for item in select value from jsonb_array_elements(payload->'items') order by value->>'id' loop
      if coalesce(item->>'quantity','') !~ '^[1-9][0-9]?$' then raise exception 'Cantidad inválida'; end if;
      qty := (item->>'quantity')::int;
      if lines @> jsonb_build_array(jsonb_build_object('id',item->>'id')) then raise exception 'Producto repetido'; end if;
      select * into product from public.products where id=item->>'id' for share;
      if not found or not product.available or product.price is null then raise exception 'Producto no disponible. Actualiza el menú'; end if;
      if product.price is distinct from (item->>'price')::numeric then raise exception 'El precio cambió. Revisa el pedido'; end if;
      amount := amount+qty*product.price;
      lines := lines || jsonb_build_object('id',product.id,'name',product.name,'price',product.price,'quantity',qty);
    end loop;
    insert into public.orders(request_id,request_body,customer,phone,address,method,zone_name,notes,whatsapp,restaurant,subtotal,fee)
    values(request_key,payload,buyer,tel,case when mode='delivery' then addr else '' end,mode,coalesce(zone.name,''),memo,cfg.whatsapp,cfg.name,amount,coalesce(zone.fee,0)) returning * into ticket;
    insert into public.order_items(order_id,product_id,name,quantity,price)
      select ticket.id,x.id,x.name,x.quantity,x.price from jsonb_to_recordset(lines) as x(id text,name text,price numeric,quantity int);
  end if;
  return (to_jsonb(ticket)-'request_body'-'request_id') || jsonb_build_object('items',(
    select jsonb_agg(jsonb_build_object('name',name,'quantity',quantity,'price',price,'subtotal',subtotal) order by id)
    from public.order_items where order_id=ticket.id));
end $$;
revoke all on function public.is_admin(), public.place_order(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.place_order(uuid,jsonb) to anon,authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('restaurant-media','restaurant-media',true,3145728,array['image/jpeg','image/png','image/webp']);
create policy restaurant_upload on storage.objects for insert to authenticated
with check (bucket_id='restaurant-media' and (select public.is_admin()));
commit;