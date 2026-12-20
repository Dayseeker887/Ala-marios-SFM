begin;

create table public.cash_days (
  day date primary key,
  opening numeric(14,2) not null check (opening>=0),
  opened_at timestamptz not null default now(),
  opened_by uuid not null,
  counted numeric(14,2) check (counted>=0),
  closed_at timestamptz,
  closed_by uuid,
  check ((closed_at is null and counted is null and closed_by is null) or
         (closed_at is not null and counted is not null and closed_by is not null))
);

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity unique,
  day date not null references public.cash_days(day),
  order_id uuid unique references public.orders(id),
  created_at timestamptz not null default now(),
  cashier uuid not null,
  payment text not null check (payment in ('cash','card','transfer')),
  subtotal numeric(14,2) not null check (subtotal>0),
  fee numeric(14,2) not null default 0 check (fee>=0),
  total numeric(14,2) generated always as (subtotal+fee) stored
);
create index sales_day_idx on public.sales(day,created_at);

create table public.sale_items (
  id bigint generated always as identity primary key,
  sale_id uuid not null references public.sales(id),
  product_id text references public.products(id) on delete set null,
  name text not null,
  quantity integer not null check (quantity between 1 and 99),
  price numeric(10,2) not null check (price>0),
  subtotal numeric(14,2) generated always as (quantity*price) stored
);
create index sale_items_sale_idx on public.sale_items(sale_id);

create table public.cash_movements (
  id uuid primary key default gen_random_uuid(),
  day date not null references public.cash_days(day),
  created_at timestamptz not null default now(),
  cashier uuid not null,
  kind text not null check (kind in ('in','out')),
  amount numeric(14,2) not null check (amount>0),
  note text not null check (length(trim(note)) between 1 and 200)
);
create index cash_movements_day_idx on public.cash_movements(day,created_at);

create table private.cash_requests (
  id uuid primary key,
  actor uuid not null,
  action text not null,
  payload jsonb not null,
  result jsonb not null
);

do $$
declare t text;
begin
  foreach t in array array['cash_days','sales','sale_items','cash_movements'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public,anon,authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
    execute format('create policy admin_read on public.%I for select to authenticated using ((select public.is_admin()))',t);
  end loop;
end $$;
revoke all on private.cash_requests from public,anon,authenticated;

create function private.cash_amount(value jsonb, allow_zero boolean) returns numeric
language plpgsql immutable set search_path='' as $$
declare n numeric;
begin
  if jsonb_typeof(value) is distinct from 'number' then raise exception 'Importe inválido'; end if;
  n := (value#>>'{}')::numeric;
  if n<(case when allow_zero then 0 else 0.01 end) or n>99999999.99 or n<>round(n,2) then
    raise exception 'Importe inválido';
  end if;
  return n;
end $$;

create function private.sale_receipt(sale public.sales) returns jsonb
language sql stable set search_path='' as $$
  select to_jsonb(sale) || jsonb_build_object('items',coalesce((
    select jsonb_agg(to_jsonb(i) order by i.id) from public.sale_items i where i.sale_id=(sale).id
  ),'[]'::jsonb));
$$;

create function private.cash_operation(request_key uuid, operation text, payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  business_day date := (now() at time zone 'America/Santo_Domingo')::date;
  register public.cash_days; old_request private.cash_requests; receipt public.sales;
  movement public.cash_movements; ticket public.orders; product public.products;
  result jsonb; item jsonb; lines jsonb := '[]'; qty integer;
  amount numeric := 0; delivery_fee numeric := 0; expected numeric;
  linked_order uuid; payment_method text := payload->>'payment'; movement_kind text := payload->>'kind';
begin
  if not public.is_admin() then raise exception 'Acceso administrativo requerido'; end if;
  if request_key is null or payload is null or pg_column_size(payload)>32000 or coalesce(operation,'') not in ('open','sale','movement','close') then
    raise exception 'Solicitud inválida';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(request_key::text,12));
  select * into old_request from private.cash_requests where id=request_key;
  if found then
    if old_request.actor<>actor or old_request.action is distinct from operation or old_request.payload is distinct from payload then raise exception 'Solicitud distinta para el mismo identificador'; end if;
    return old_request.result;
  end if;
  if operation='close' and payload ? 'day' then
    if coalesce(payload->>'day','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (payload->>'day')::date>business_day then raise exception 'Fecha de caja inválida'; end if;
    business_day := (payload->>'day')::date;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(business_day::text,13));
  select * into register from public.cash_days where day=business_day for update;
  if operation='open' then
    if found then raise exception 'La caja de hoy ya fue abierta'; end if;
    insert into public.cash_days(day,opening,opened_by) values(business_day,private.cash_amount(payload->'opening',true),actor) returning * into register;
    result := to_jsonb(register);
  else
    if not found or register.closed_at is not null then raise exception 'Abre la caja antes de registrar operaciones'; end if;
    if operation='sale' then
      if coalesce(payment_method,'') not in ('cash','card','transfer') then raise exception 'Método de pago inválido'; end if;
      if nullif(payload->>'order_id','') is not null then
        linked_order := (payload->>'order_id')::uuid;
        select * into ticket from public.orders where id=linked_order for update;
        if not found or ticket.status='Cancelado' then raise exception 'Pedido no disponible para cobrar'; end if;
        if exists(select 1 from public.sales where order_id=linked_order) then raise exception 'Este pedido ya fue cobrado'; end if;
        amount := ticket.subtotal;
        delivery_fee := ticket.fee;
      else
        if jsonb_typeof(payload->'items') is distinct from 'array' then raise exception 'Venta inválida'; end if;
        if jsonb_array_length(payload->'items') not between 1 and 60 then raise exception 'Venta inválida'; end if;
        for item in select value from jsonb_array_elements(payload->'items') order by value->>'id' loop
          if coalesce(item->>'quantity','') !~ '^[1-9][0-9]?$' then raise exception 'Cantidad inválida'; end if;
          qty := (item->>'quantity')::int;
          if lines @> jsonb_build_array(jsonb_build_object('id',item->>'id')) then raise exception 'Producto repetido'; end if;
          select * into product from public.products where id=item->>'id' for share;
          if not found or not product.available or product.price is null then raise exception 'Producto no disponible'; end if;
          if product.price is distinct from (item->>'price')::numeric then raise exception 'El precio cambió. Actualiza el catálogo'; end if;
          amount := amount+qty*product.price;
          lines := lines || jsonb_build_object('id',product.id,'name',product.name,'price',product.price,'quantity',qty);
        end loop;
      end if;
      insert into public.sales(day,order_id,cashier,payment,subtotal,fee)
      values(business_day,linked_order,actor,payment_method,amount,delivery_fee) returning * into receipt;
      if linked_order is not null then
        insert into public.sale_items(sale_id,product_id,name,quantity,price)
          select receipt.id,i.product_id,i.name,i.quantity,i.price from public.order_items i where i.order_id=linked_order;
      else
        insert into public.sale_items(sale_id,product_id,name,quantity,price)
          select receipt.id,x.id,x.name,x.quantity,x.price from jsonb_to_recordset(lines) as x(id text,name text,price numeric,quantity int);
      end if;
      result := private.sale_receipt(receipt);
    elsif operation='movement' then
      if coalesce(movement_kind,'') not in ('in','out') or coalesce(length(trim(payload->>'note')),0) not between 1 and 200 then raise exception 'Movimiento inválido'; end if;
      amount := private.cash_amount(payload->'amount',false);
      if movement_kind='out' then
        select register.opening+coalesce((select sum(s.total) from public.sales s where s.day=business_day and s.payment='cash'),0)
          +coalesce((select sum(case when m.kind='in' then m.amount else -m.amount end) from public.cash_movements m where m.day=business_day),0) into expected;
        if amount>expected then raise exception 'El retiro supera el efectivo esperado'; end if;
      end if;
      insert into public.cash_movements(day,cashier,kind,amount,note) values(business_day,actor,movement_kind,amount,trim(payload->>'note')) returning * into movement;
      result := to_jsonb(movement);
    elsif operation='close' then
      update public.cash_days set counted=private.cash_amount(payload->'counted',true),closed_at=now(),closed_by=actor where day=business_day returning * into register;
      result := to_jsonb(register);
    end if;
  end if;
  insert into private.cash_requests values(request_key,actor,operation,payload,result);
  return result;
end $$;

-- Public API wrapper delegates to a non-exposed, explicitly authorized transaction.
create function public.cash_operation(request_key uuid, operation text, payload jsonb) returns jsonb
language sql security invoker set search_path='' as $$
  select private.cash_operation(request_key,operation,payload);
$$;

create function public.cash_report(report_day date) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
begin
  if not public.is_admin() then raise exception 'Acceso administrativo requerido'; end if;
  return jsonb_build_object(
    'session',(select to_jsonb(d) from public.cash_days d where d.day=report_day),
    'sales',coalesce((select jsonb_agg(private.sale_receipt(s) order by s.created_at desc,s.number desc) from public.sales s where s.day=report_day),'[]'::jsonb),
    'movements',coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at desc) from public.cash_movements m where m.day=report_day),'[]'::jsonb)
  );
end $$;

revoke all on function private.cash_amount(jsonb,boolean),private.sale_receipt(public.sales),private.cash_operation(uuid,text,jsonb),public.cash_operation(uuid,text,jsonb),public.cash_report(date) from public,anon,authenticated;
grant usage on schema private to authenticated;
grant execute on function private.cash_operation(uuid,text,jsonb),private.sale_receipt(public.sales),public.cash_operation(uuid,text,jsonb),public.cash_report(date) to authenticated;
commit;
