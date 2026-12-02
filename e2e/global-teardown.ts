import { existsSync, readFileSync, unlinkSync } from "node:fs";
import { hayDB, NOMBRE_PRUEBA, sql } from "./db";

/**
 * Saca TODO lo creado por las pruebas (clientes PRUEBA-E2E con teléfono 22355xxxxx, sus pedidos, comandas y avisos),
 * descuenta lo que sumaron a las categorías y devuelve la mesa 37 y la numeración del día a como estaban.
 * Todo en una sola operación: si algo no cuadra, no se toca nada.
 */
export default async function globalTeardown() {
  if (!hayDB()) return;
  const archivo = "e2e/.estado-previo.json";
  const previo = existsSync(archivo) ? JSON.parse(readFileSync(archivo, "utf8")) : {};
  const mesa = JSON.stringify(previo.mesa ?? null).replaceAll("$", "");
  sql(`do $x$ declare ids uuid[]; ped uuid[]; begin
    select array_agg(id) into ids from public.profiles where full_name like '${NOMBRE_PRUEBA}%' and is_customer and tel_norm like '22355%';
    if ids is null then return; end if;
    select coalesce(array_agg(id), '{}') into ped from public.orders where customer_id = any(ids);
    if exists (select 1 from public.orders where id = any(ped) and customer_name not like '${NOMBRE_PRUEBA}%') then
      raise exception 'Hay pedidos de prueba con otro nombre: no se toca nada';
    end if;
    update public.categories c set sales_count = greatest(0, coalesce(c.sales_count, 0) - v.n)
      from (select p.category_id, sum(coalesce((i->>'quantity')::numeric, 1))::bigint n
            from public.orders o cross join jsonb_array_elements(o.items) i join public.products p on p.name = i->>'name'
            where o.id = any(ped) and not o.es_comanda group by 1) v
      where c.id = v.category_id;
    -- Stock: lo que descontaron los pedidos de prueba cobrados vuelve a su lugar.
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    perform public.ajustar_stock((select coalesce(jsonb_object_agg(k, -(v::numeric)), '{}'::jsonb) from jsonb_each_text(public.cantidades_por_producto(o.items)) e(k, v)), o.origen = 'web')
      from public.orders o where o.id = any(ped) and o.stock_descontado;
    delete from public.kitchen_tickets where order_id = any(ped);
    delete from public.push_subscriptions s where to_jsonb(s)->>'order_id' in (select unnest(ped)::text);
    delete from public.orders where id = any(ped);
    delete from public.profiles where id = any(ids);
    delete from auth.users where id = any(ids);
    ${previo.mesa ? `update public.salon_tables t set status = o.status, total = o.total, items = o.items, order_type = o.order_type,
        current_order_id = o.current_order_id, updated_at = o.updated_at
      from jsonb_populate_record(null::public.salon_tables, $m$${mesa}$m$::jsonb) o
      where t.id = 37 and t.items::text like '%${NOMBRE_PRUEBA}%';` : ""}
    -- Numeración del día: queda en el último número que sigue existiendo (los de prueba ya no están).
    update public.contador_pedidos c set ultimo = coalesce((select max(o.numero_dia) from public.orders o
        where o.numero_dia is not null and (o.created_at at time zone 'America/Argentina/Buenos_Aires')::date = c.dia), 0)
      where c.dia >= current_date - 1;
    delete from public.contador_pedidos where ultimo = 0 and dia >= current_date - 1;
  end $x$;`, true);
  if (existsSync(archivo)) unlinkSync(archivo);
}
