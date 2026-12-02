-- Aditiva. 1) Avisos de la carta (plato del día y promociones): la tabla faltaba y el panel fallaba sin decirlo.
-- 2) cambiar_estado_pedido: mensajes en palabras y un pago online sin terminar se puede cancelar.
create table if not exists public.menu_notifications (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text,
  type text,
  reference_id text,
  created_at timestamptz not null default now()
);
alter table public.menu_notifications enable row level security;
drop policy if exists "ver" on public.menu_notifications;
create policy "ver" on public.menu_notifications for select to anon, authenticated using (true);
drop policy if exists "personal" on public.menu_notifications;
create policy "personal" on public.menu_notifications for insert to authenticated with check ((select public.is_staff()));
grant select on public.menu_notifications to anon, authenticated;
grant insert on public.menu_notifications to authenticated;
create index if not exists menu_notifications_fecha_idx on public.menu_notifications (created_at desc);

create or replace function public.cambiar_estado_pedido(p_id uuid, p_estado text)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare o public.orders%rowtype; orden text[] := array['recibido','tomado','en_preparacion','listo','entregado']; v text := p_estado;
begin
  if not (public.es_servidor() or public.is_staff()) then raise exception 'No autorizado'; end if;
  select * into o from public.orders where id = p_id for update;
  if not found then raise exception 'El pedido no existe'; end if;
  if v not in ('tomado','en_preparacion','listo','en_camino','entregado','cancelado') then raise exception 'Estado inválido'; end if;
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
