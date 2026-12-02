-- Aditiva (2026-12-02).
-- 1) Sin el estado "en preparación": Recibido → Tomado → Listo / En camino → Entregado (+ Cancelado).
--    "en_preparacion" queda permitido en la columna (no se toca el CHECK), pero cualquier escritura lo convierte en "tomado".
-- 2) Pedidos editables: total recalculado, stock por diferencia (una sola vez), saldo (lo mueve el trigger orders_saldo),
--    diferencia a cobrar o devolver si ya estaba cobrado, y quién editó y cuándo.

-- ---------- estados
create or replace function public.normalizar_estado(p text)
 returns text language sql immutable set search_path to ''
as $function$
  select case lower(coalesce(p, 'recibido'))
    when 'pending' then 'recibido' when 'completed' then 'entregado' when 'paid' then 'entregado'
    when 'delivered' then 'entregado' when 'cancelled' then 'cancelado' when 'canceled' then 'cancelado'
    when 'en_preparacion' then 'tomado'
    else lower(coalesce(p, 'recibido')) end $function$;

update public.orders set status = 'tomado' where status = 'en_preparacion';

create or replace function public.cambiar_estado_pedido(p_id uuid, p_estado text)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare o public.orders%rowtype; orden text[] := array['recibido','tomado','listo','entregado']; v text := public.normalizar_estado(p_estado);
begin
  if not (public.es_servidor() or public.is_staff()) then raise exception 'No autorizado'; end if;
  select * into o from public.orders where id = p_id for update;
  if not found then raise exception 'El pedido no existe'; end if;
  if v not in ('tomado','listo','en_camino','entregado','cancelado') then raise exception 'Estado inválido'; end if;
  if o.status = v then return jsonb_build_object('estado', v, 'cambio', false); end if;
  if o.status = 'entregado' then raise exception 'El pedido ya fue entregado.'; end if;
  if o.status = 'cancelado' then raise exception 'El pedido está cancelado.'; end if;
  if o.status = 'pending_payment' and v <> 'cancelado' then
    raise exception 'Este pedido espera el pago con Mercado Pago: no se prepara hasta que se pague. Si no lo van a pagar, cancelalo.';
  end if;
  if v = 'cancelado' then
    if not (public.es_servidor() or public.tiene_rol('ADMIN','MANAGER','WAITER')) then raise exception 'Sin permiso para cancelar'; end if;
  else
    if v in ('listo','en_camino') then v := case when o.delivery_type = 'delivery' then 'en_camino' else 'listo' end; end if;
    if o.status = v then return jsonb_build_object('estado', v, 'cambio', false); end if;
    if array_position(orden, replace(v, 'en_camino', 'listo')) <= array_position(orden, replace(o.status, 'en_camino', 'listo')) then
      raise exception 'El pedido ya avanzó a %', o.status;
    end if;
  end if;
  update public.orders set status = v where id = p_id;
  return jsonb_build_object('estado', v, 'cambio', true);
end $function$;

-- Cocina: "PREPARING" (comandas viejas o del local) ahora es "tomado".
create or replace function public.cocina_a_pedido_trg()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  update public.orders o set status = case new.status
      when 'PREPARING' then 'tomado'
      when 'READY' then case when o.delivery_type = 'delivery' then 'en_camino' else 'listo' end
      else 'entregado' end
  where o.id = new.order_id and (
       (new.status = 'PREPARING' and o.status = 'recibido')
    or (new.status = 'READY'     and o.status in ('recibido','tomado'))
    or (new.status = 'DELIVERED' and o.status in ('recibido','tomado','listo','en_camino')));
  return null;
end $function$;

-- ---------- edición
alter table public.orders add column if not exists stock_descontado boolean not null default false;
alter table public.orders add column if not exists diferencia_cobro numeric not null default 0;
alter table public.orders add column if not exists ediciones jsonb not null default '[]'::jsonb;

-- Aplica al stock una diferencia de cantidades por producto (positiva descuenta, negativa devuelve).
create or replace function public.ajustar_stock(p_delta jsonb, p_web boolean)
 returns void language plpgsql security definer set search_path to ''
as $function$
begin
  if not (public.es_servidor() or public.tiene_rol('ADMIN','MANAGER','WAITER')) then raise exception 'No autorizado'; end if;
  with d as (select key::uuid as id, value::numeric as cant from jsonb_each_text(p_delta) where value::numeric <> 0),
  prod as (
    update public.products p set stock = coalesce(p.stock, 0) - d.cant, vendidos = coalesce(p.vendidos, 0) + d.cant::integer
    from d where p.id = d.id and not (p_web and coalesce(p.track_stock, false)))
  update public.insumos s set stock_actual = coalesce(s.stock_actual, 0) - u.cant
  from (select r.insumo_id, sum(r.qty * d.cant) as cant from d join public.recetas_insumos r on r.menu_product_id = d.id group by 1) u
  where s.id = u.insumo_id;
end $function$;

-- Cantidades por producto de una lista de ítems (solo productos reales).
create or replace function public.cantidades_por_producto(p_items jsonb)
 returns jsonb language sql immutable set search_path to ''
as $function$
  select coalesce(jsonb_object_agg(id, cant), '{}'::jsonb) from (
    select i->>'id' as id, sum((i->>'quantity')::numeric) as cant
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) i
    where i->>'id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' and (i->>'quantity') ~ '^[0-9]+(\.[0-9]+)?$'
    group by 1) x $function$;

-- Al cobrar un pedido web: descuenta su stock una sola vez.
create or replace function public.cobrar_stock_pedido(p_id uuid)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare o public.orders%rowtype;
begin
  if not (public.es_servidor() or public.tiene_rol('ADMIN','MANAGER','WAITER')) then raise exception 'No autorizado'; end if;
  select * into o from public.orders where id = p_id for update;
  if not found or o.stock_descontado or o.status in ('cancelado','pending_payment') or o.es_abono then return; end if;
  perform public.ajustar_stock(public.cantidades_por_producto(o.items), o.origen = 'web');
  update public.orders set stock_descontado = true where id = p_id;
end $function$;

-- Edita un pedido: ítems, nota, medio de pago y dirección. Todo o nada.
create or replace function public.editar_pedido(p_id uuid, p_items jsonb, p_nota text default null, p_medio text default null, p_direccion text default null)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare o public.orders%rowtype; nuevo_total numeric; dif numeric; antes jsonb; ahora jsonb; delta jsonb;
begin
  if not (public.es_servidor() or public.tiene_rol('ADMIN','MANAGER','WAITER')) then raise exception 'No autorizado'; end if;
  select * into o from public.orders where id = p_id for update;
  if not found then raise exception 'El pedido no existe'; end if;
  if o.status = 'cancelado' then raise exception 'No se puede editar un pedido cancelado.'; end if;
  if o.es_abono then raise exception 'Un abono no se edita.'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'El pedido tiene que tener al menos un producto.'; end if;
  if p_medio is not null and p_medio not in ('CASH','CARD','BANK_TRANSFER','MERCADO_PAGO','SANTANDER_RIO','GETNET','CUENTA_CORRIENTE') then
    raise exception 'Medio de pago inválido.';
  end if;

  select greatest(0, round(coalesce(sum(coalesce((i->>'price')::numeric, 0) * coalesce((i->>'quantity')::numeric, 1)), 0) - coalesce(o.discount, 0), 2))
    into nuevo_total from jsonb_array_elements(p_items) i where coalesce((i->>'is_meta')::boolean, false) = false and i->>'id' is distinct from 'meta-customer';
  dif := nuevo_total - coalesce(o.total, 0);

  -- Stock: solo la diferencia, y solo si ya se había descontado.
  if o.stock_descontado then
    antes := public.cantidades_por_producto(o.items);
    ahora := public.cantidades_por_producto(p_items);
    select coalesce(jsonb_object_agg(k, coalesce((ahora->>k)::numeric, 0) - coalesce((antes->>k)::numeric, 0)), '{}'::jsonb) into delta
      from (select jsonb_object_keys(antes) k union select jsonb_object_keys(ahora)) ks;
    perform public.ajustar_stock(delta, o.origen = 'web');
  end if;

  update public.orders set
    items = p_items,
    total = nuevo_total,
    payment_notes = coalesce(p_nota, payment_notes),
    payment_method = coalesce(p_medio, payment_method),
    delivery_info = case when delivery_type = 'delivery' and p_direccion is not null then p_direccion else delivery_info end,
    -- Ya cobrado (no a cuenta): queda registrada la diferencia a cobrar (+) o devolver (−).
    diferencia_cobro = diferencia_cobro + case when paid and not es_cc then dif else 0 end,
    ediciones = ediciones || jsonb_build_array(jsonb_build_object(
      'en', now(), 'por', auth.uid(), 'total_antes', o.total, 'total_despues', nuevo_total, 'cobrado', o.paid and not o.es_cc))
  where id = p_id;

  update public.kitchen_tickets k set items = (
      select coalesce(jsonb_agg(jsonb_build_object('name', i->>'name', 'quantity', (i->>'quantity')::numeric, 'price', (i->>'price')::numeric,
        'notes', i->>'notes')), '[]'::jsonb)
      from jsonb_array_elements(p_items) i where i->>'id' is distinct from 'meta-customer'),
    notes = case when p_nota is not null then p_nota else k.notes end
  where k.order_id = p_id and k.status in ('PENDING','PREPARING','READY');

  return jsonb_build_object('total', nuevo_total, 'diferencia', dif, 'cobrado', o.paid and not o.es_cc);
end $function$;

grant execute on function public.editar_pedido(uuid, jsonb, text, text, text) to authenticated;
grant execute on function public.cobrar_stock_pedido(uuid) to authenticated;
