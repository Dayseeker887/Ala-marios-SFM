-- Run in a disposable Supabase database after applying both migrations.
-- All mutations in this acceptance test are rolled back.
begin;
update public.restaurant_settings set accepting=true,whatsapp='18095550100',pickup=true,delivery=true where id=1;
insert into public.delivery_zones(id,name,fee) values('qa-zone','QA zone',35.50);
set local role anon;
do $$
declare
  body jsonb := '{"customer":"Cliente QA","phone":"8095550101","address":"Dirección QA","zone_id":"qa-zone","method":"delivery","fee":35.50,"notes":"","items":[{"id":"plato-26","quantity":2,"price":75}]}';
  key uuid := gen_random_uuid(); first_receipt jsonb; second_receipt jsonb;
begin
  first_receipt := public.place_order(key,body);
  if first_receipt->>'status'<>'Pendiente' or (first_receipt->>'total')::numeric<>185.50
     or (first_receipt->'items'->0->>'subtotal')::numeric<>150 then raise exception 'Fallo del cálculo'; end if;
  second_receipt := public.place_order(key,body);
  if first_receipt->>'id'<>second_receipt->>'id' then raise exception 'Pedido duplicado'; end if;
  begin
    perform public.place_order(gen_random_uuid(),jsonb_set(body,'{items,0,price}','1'));
    raise exception using errcode='XX000',message='Se aceptó un precio desactualizado';
  exception when raise_exception then null; end;
  begin
    perform public.place_order(gen_random_uuid(),jsonb_set(body,'{fee}','0'));
    raise exception using errcode='XX000',message='Se aceptó una tarifa desactualizada';
  exception when raise_exception then null; end;
  begin
    perform public.place_order(gen_random_uuid(),jsonb_set(body,'{items,0,id}','"plato-19"'));
    raise exception using errcode='XX000',message='Se aceptó un producto sin precio';
  exception when raise_exception then null; end;
  if has_table_privilege(current_user,'public.orders','SELECT') or
     has_table_privilege(current_user,'public.products','UPDATE') then raise exception 'Permisos anónimos excesivos'; end if;
end $$;
reset role;
set local role authenticated;
do $$
begin
 if public.is_admin() or exists(select 1 from public.orders) or exists(select 1 from public.order_items) then raise exception 'Lectura privada sin perfil'; end if;
 if has_table_privilege(current_user,'public.profiles','INSERT') or has_column_privilege(current_user,'public.orders','fee','UPDATE')
 then raise exception 'Permisos de escritura excesivos'; end if;
end $$;
reset role;
do $$
begin
 if (select count(*) from public.orders where phone='8095550101')<>1 then raise exception 'Se esperaba un solo pedido de prueba'; end if;
 update public.orders set status='Confirmado' where phone='8095550101';
 if (select count(*) from public.order_history h join public.orders o on h.order_id=o.id where o.phone='8095550101')<>2 then raise exception 'Historial incompleto'; end if;
end $$;
rollback;