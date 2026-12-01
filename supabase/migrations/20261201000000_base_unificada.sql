-- ============================================================================
-- Base unificada de bloom-2.  SOLO para "bloom nuevo" (zcgctaqzqcpqopforttc).
-- NUNCA correr en "bloom final" (elvifblvjvcbwabhrlco): es la base del local, solo lectura.
-- Es transaccional y se puede repetir. No borra filas.
--
--  1. Estructura que falta para recibir la copia de "bloom final".
--  2. Estados únicos: recibido, tomado, en_preparacion, listo, en_camino, entregado, cancelado
--     (pending_payment = pago online sin terminar; todavía no es un pedido).
--  3. Cuentas corrientes: abono = pedido con ítem "cc-payment". El saldo lo mueve un solo trigger.
--  4. Cocina y pedido sincronizados en los dos sentidos.
--  5. Informes desde la misma fuente.
--  6. RLS: sin sesión no se lee ni se toca nada privado; cada rol, lo suyo.
-- ============================================================================
BEGIN;

-- Vistas (no guardan datos): se vuelven a crear más abajo.
DROP VIEW IF EXISTS public.v_cc_pedidos;
DROP VIEW IF EXISTS public.v_cc_saldos;
DROP VIEW IF EXISTS public.raw_products;
DROP VIEW IF EXISTS public.v_stock;

-- ── 1. Estructura ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.proveedores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nombre text NOT NULL, cuit text, telefono text, email text,
  saldo_cc numeric DEFAULT 0, activo boolean DEFAULT true, created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(), historial_pagos jsonb DEFAULT '[]'::jsonb);

CREATE TABLE IF NOT EXISTS public.compras (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proveedor_id uuid REFERENCES public.proveedores(id) ON DELETE SET NULL,
  numero_factura text, fecha timestamptz DEFAULT now(), total numeric DEFAULT 0,
  metodo_pago text NOT NULL CHECK (metodo_pago IN ('efectivo','cuenta_corriente')),
  observaciones text, created_at timestamptz DEFAULT now());

CREATE TABLE IF NOT EXISTS public.insumos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nombre text NOT NULL,
  unidad text NOT NULL CHECK (unidad IN ('kg','g','l','ml','un')),
  stock_actual numeric DEFAULT 0, stock_minimo numeric DEFAULT 0, precio_ultima_compra numeric DEFAULT 0,
  proveedor_id uuid REFERENCES public.proveedores(id) ON DELETE SET NULL,
  categoria text DEFAULT 'General', activo boolean DEFAULT true,
  created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());

CREATE TABLE IF NOT EXISTS public.compras_detalle (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compra_id uuid REFERENCES public.compras(id) ON DELETE CASCADE,
  insumo_id uuid REFERENCES public.insumos(id) ON DELETE SET NULL,
  cantidad numeric NOT NULL CHECK (cantidad > 0),
  precio_unitario numeric NOT NULL CHECK (precio_unitario >= 0),
  subtotal numeric GENERATED ALWAYS AS (cantidad * precio_unitario) STORED);

CREATE TABLE IF NOT EXISTS public.recetas_insumos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  menu_product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  insumo_id uuid NOT NULL REFERENCES public.insumos(id) ON DELETE CASCADE,
  qty numeric NOT NULL DEFAULT 1, created_at timestamptz DEFAULT now(),
  UNIQUE (menu_product_id, insumo_id));

CREATE TABLE IF NOT EXISTS public.recipes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  menu_product_id uuid REFERENCES public.products(id) ON DELETE CASCADE,
  raw_product_id uuid REFERENCES public.products(id) ON DELETE CASCADE,
  qty numeric NOT NULL CHECK (qty > 0), created_at timestamptz DEFAULT now(),
  UNIQUE (menu_product_id, raw_product_id));

CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  raw_product_id uuid REFERENCES public.products(id) ON DELETE CASCADE,
  qty numeric NOT NULL,
  reason text NOT NULL CHECK (reason IN ('purchase','sale','waste','adjustment','opening')),
  ref_table text, ref_id uuid, note text, created_at timestamptz DEFAULT now(),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  supplier_id uuid REFERENCES public.suppliers(id) ON DELETE SET NULL);

CREATE TABLE IF NOT EXISTS public.daily_promotions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, price numeric DEFAULT 0,
  active boolean DEFAULT true, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS public.delivery_persons (
  id serial PRIMARY KEY, name text NOT NULL, active boolean DEFAULT true, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS public.gastos_fijos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nombre text NOT NULL, monto numeric NOT NULL,
  fecha_vencimiento date NOT NULL,
  estado text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','pagado')),
  categoria text DEFAULT 'general', recurrente boolean DEFAULT true, observaciones text,
  created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(),
  historial_pagos jsonb DEFAULT '[]'::jsonb);
CREATE TABLE IF NOT EXISTS public.loyalty_members (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS public.pedidos_whatsapp (
  id bigserial PRIMARY KEY, numero_cliente text NOT NULL, nombre_cliente text, mensaje_original text NOT NULL,
  items jsonb NOT NULL, total numeric(10,2) NOT NULL,
  estado text DEFAULT 'pendiente' CHECK (estado IN ('pendiente','confirmado','preparando','listo','entregado','cancelado')),
  created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS public.product_addons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, price numeric NOT NULL DEFAULT 0,
  applies_to text[] DEFAULT '{}', active boolean DEFAULT true);
CREATE TABLE IF NOT EXISTS public.productos (
  id bigserial PRIMARY KEY, nombre text NOT NULL, descripcion text, categoria text,
  precio numeric(10,2) NOT NULL, tiempo_preparacion integer DEFAULT 15,
  disponible boolean DEFAULT true, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS public.staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), full_name text NOT NULL,
  role text NOT NULL DEFAULT 'WAITER' CHECK (role IN ('WAITER','KITCHEN','MANAGER')),
  active boolean DEFAULT true, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS public.staff_hours (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  clock_in timestamptz DEFAULT now(), clock_out timestamptz, total_hours numeric(5,2),
  created_at timestamptz DEFAULT now());

-- Suscripciones push: solo las toca el servidor (service_role).
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  endpoint text NOT NULL, p256dh text NOT NULL, auth text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id, endpoint));

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS delivery_person_id integer,
  ADD COLUMN IF NOT EXISTS discount numeric(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS origen text NOT NULL DEFAULT 'local',
  ADD COLUMN IF NOT EXISTS estado_original text,
  ADD COLUMN IF NOT EXISTS estados_hora jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS es_comanda boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS ref_pago text;
COMMENT ON COLUMN public.orders.origen IS 'web = lo mandó el cliente; local = lo cargó el personal';
COMMENT ON COLUMN public.orders.es_comanda IS 'Pedido por QR de mesa: se cobra al cerrar la mesa, no es una venta aparte';
COMMENT ON COLUMN public.orders.estado_original IS 'Estado que traía de "bloom final" antes de convertirlo';

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS name text, ADD COLUMN IF NOT EXISTS points integer,
  ADD COLUMN IF NOT EXISTS total_spent numeric, ADD COLUMN IF NOT EXISTS visits integer,
  ADD COLUMN IF NOT EXISTS discount_pct integer, ADD COLUMN IF NOT EXISTS cuit text;
ALTER TABLE public.customers ALTER COLUMN full_name DROP NOT NULL;
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email text, ADD COLUMN IF NOT EXISTS points integer;
ALTER TABLE public.salon_tables ADD COLUMN IF NOT EXISTS items_old jsonb;
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();
ALTER TABLE public.products
  ALTER COLUMN stock TYPE numeric, ALTER COLUMN min_stock TYPE numeric;
ALTER TABLE public.categories ALTER COLUMN sales_count TYPE bigint;
ALTER TABLE public.app_settings ALTER COLUMN plato_dia_price TYPE numeric;

-- Teléfonos: los datos reales traen formatos viejos y repetidos. Se guardan como están y se
-- comparan por tel_norm (misma regla que lib/phone.ts). Si hay repetidos, /acceso no deja entrar.
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_phone_format;
DROP INDEX IF EXISTS public.profiles_customer_phone_uniq;

CREATE OR REPLACE FUNCTION public.normalizar_telefono(p text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE d text := regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g'); n int;
BEGIN
  IF d = '' THEN RETURN NULL; END IF;
  IF d LIKE '00%' THEN d := substr(d, 3); END IF;
  IF d LIKE '549%' THEN d := substr(d, 4);
  ELSIF d LIKE '54%' AND length(d) >= 12 THEN d := substr(d, 3); END IF;
  IF d LIKE '0%' THEN d := substr(d, 2); END IF;
  IF length(d) = 7 THEN RETURN '223' || d; END IF;
  IF length(d) = 9 AND d LIKE '15%' THEN RETURN '223' || substr(d, 3); END IF;
  IF length(d) = 12 THEN
    FOREACH n IN ARRAY ARRAY[2,3,4] LOOP
      IF substr(d, n + 1, 2) = '15' THEN RETURN substr(d, 1, n) || substr(d, n + 3); END IF;
    END LOOP;
    RETURN NULL;
  END IF;
  IF length(d) = 10 THEN RETURN d; END IF;
  RETURN NULL;
END $$;
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS tel_norm text GENERATED ALWAYS AS (public.normalizar_telefono(phone)) STORED;
CREATE INDEX IF NOT EXISTS profiles_tel_norm_idx ON public.profiles (tel_norm);

-- ── 2. Estados ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.normalizar_estado(p text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE lower(coalesce(p, 'recibido'))
    WHEN 'pending' THEN 'recibido' WHEN 'completed' THEN 'entregado' WHEN 'paid' THEN 'entregado'
    WHEN 'delivered' THEN 'entregado' WHEN 'cancelled' THEN 'cancelado' WHEN 'canceled' THEN 'cancelado'
    ELSE lower(coalesce(p, 'recibido')) END $$;

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_status_valido;
UPDATE public.orders SET estado_original = status, status = public.normalizar_estado(status)
 WHERE status IS DISTINCT FROM public.normalizar_estado(status);
ALTER TABLE public.orders ALTER COLUMN status SET DEFAULT 'recibido', ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.orders ADD CONSTRAINT orders_status_valido CHECK (status IN
  ('recibido','tomado','en_preparacion','listo','en_camino','entregado','cancelado','pending_payment'));

-- Red de seguridad: si algún camino escribe un estado viejo se traduce, y queda la hora de cada paso.
CREATE OR REPLACE FUNCTION public.orders_estado_trg()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.status := public.normalizar_estado(NEW.status);
  IF TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.estados_hora := coalesce(NEW.estados_hora, '{}'::jsonb) || jsonb_build_object(NEW.status, now());
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS orders_estado ON public.orders;
CREATE TRIGGER orders_estado BEFORE INSERT OR UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_estado_trg();

-- ── 3. Cuentas corrientes ───────────────────────────────────────────────────
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS es_abono boolean GENERATED ALWAYS AS
    (items @> '[{"id":"cc-payment"}]'::jsonb OR items @> '[{"name":"ABONO CUENTA CORRIENTE"}]'::jsonb) STORED,
  ADD COLUMN IF NOT EXISTS es_cc boolean GENERATED ALWAYS AS
    ((coalesce(cuenta_corriente, false) OR coalesce(payment_method, '') = 'CUENTA_CORRIENTE')
      AND NOT (items @> '[{"id":"cc-payment"}]'::jsonb OR items @> '[{"name":"ABONO CUENTA CORRIENTE"}]'::jsonb)) STORED;
CREATE INDEX IF NOT EXISTS orders_cc_idx ON public.orders (customer_id, created_at) WHERE es_cc OR es_abono;
CREATE INDEX IF NOT EXISTS orders_created_idx ON public.orders (created_at DESC);
CREATE INDEX IF NOT EXISTS orders_activos_idx ON public.orders (status) WHERE status NOT IN ('entregado','cancelado');
CREATE UNIQUE INDEX IF NOT EXISTS orders_ref_pago_uniq ON public.orders (ref_pago) WHERE ref_pago IS NOT NULL;

-- Único lugar que mueve profiles.balance: pedido a cuenta suma, abono resta, cancelado o borrado se revierte.
CREATE OR REPLACE FUNCTION public.orders_saldo_trg()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE antes numeric := 0; ahora numeric := 0;
BEGIN
  IF TG_OP <> 'INSERT' AND OLD.status NOT IN ('cancelado','pending_payment') THEN
    antes := CASE WHEN OLD.es_abono THEN -OLD.total WHEN OLD.es_cc THEN OLD.total ELSE 0 END;
  END IF;
  IF TG_OP <> 'DELETE' AND NEW.status NOT IN ('cancelado','pending_payment') THEN
    ahora := CASE WHEN NEW.es_abono THEN -NEW.total WHEN NEW.es_cc THEN NEW.total ELSE 0 END;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.customer_id IS NOT DISTINCT FROM NEW.customer_id THEN
    IF ahora <> antes AND NEW.customer_id IS NOT NULL THEN
      UPDATE public.profiles SET balance = coalesce(balance, 0) + ahora - antes WHERE id = NEW.customer_id;
    END IF;
  ELSE
    IF TG_OP <> 'INSERT' AND antes <> 0 AND OLD.customer_id IS NOT NULL THEN
      UPDATE public.profiles SET balance = coalesce(balance, 0) - antes WHERE id = OLD.customer_id;
    END IF;
    IF TG_OP <> 'DELETE' AND ahora <> 0 AND NEW.customer_id IS NOT NULL THEN
      UPDATE public.profiles SET balance = coalesce(balance, 0) + ahora WHERE id = NEW.customer_id;
    END IF;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS orders_saldo ON public.orders;
CREATE TRIGGER orders_saldo AFTER INSERT OR UPDATE OR DELETE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_saldo_trg();

-- Saldo guardado contra el detalle. diferencia <> 0 = no cuadra (se informa, no se corrige).
CREATE OR REPLACE VIEW public.v_cc_saldos WITH (security_invoker = true) AS
WITH mov AS (
  SELECT customer_id,
         coalesce(sum(total) FILTER (WHERE es_cc), 0)    AS pedidos,
         coalesce(sum(total) FILTER (WHERE es_abono), 0) AS abonos,
         count(*) FILTER (WHERE es_cc)                   AS cantidad_pedidos,
         max(created_at)                                 AS ultimo_movimiento
  FROM public.orders
  WHERE (es_cc OR es_abono) AND customer_id IS NOT NULL AND status NOT IN ('cancelado','pending_payment')
  GROUP BY customer_id)
SELECT p.id AS cliente_id, p.full_name AS nombre, p.phone AS telefono,
       coalesce(p.balance, 0) AS saldo,
       coalesce(m.pedidos, 0) AS pedidos, coalesce(m.abonos, 0) AS abonos,
       coalesce(p.balance, 0) - (coalesce(m.pedidos, 0) - coalesce(m.abonos, 0)) AS diferencia,
       coalesce(m.cantidad_pedidos, 0) AS cantidad_pedidos, m.ultimo_movimiento
FROM public.profiles p LEFT JOIN mov m ON m.customer_id = p.id
WHERE p.is_customer OR m.customer_id IS NOT NULL OR coalesce(p.balance, 0) <> 0;

-- Estado real de cada pedido a cuenta: los abonos cubren primero lo más viejo.
-- Si el saldo guardado es MAYOR que el detalle, esa deuda sin detalle se toma como la más vieja;
-- si es menor, no se da por pagado nada que no tenga un abono. Así nunca hay verde de más.
CREATE OR REPLACE VIEW public.v_cc_pedidos WITH (security_invoker = true) AS
WITH cc AS (
  SELECT o.id, o.customer_id, o.created_at, o.total, o.items, o.status,
         sum(o.total) OVER (PARTITION BY o.customer_id ORDER BY o.created_at, o.id) AS acumulado
  FROM public.orders o
  WHERE o.es_cc AND o.customer_id IS NOT NULL AND o.status NOT IN ('cancelado','pending_payment')),
calc AS (
  SELECT cc.*, least(cc.total, greatest(0,
           greatest(0, coalesce(s.abonos, 0) - greatest(0, coalesce(s.diferencia, 0))) - (cc.acumulado - cc.total))) AS pagado
  FROM cc LEFT JOIN public.v_cc_saldos s ON s.cliente_id = cc.customer_id)
SELECT id, customer_id AS cliente_id, created_at, total, items, status, pagado, total - pagado AS falta,
       CASE WHEN pagado >= total THEN 'pagado' WHEN pagado > 0 THEN 'parcial' ELSE 'impago' END AS estado_pago
FROM calc;

-- ── Roles ───────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.tiene_rol(VARIADIC p_roles text[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.is_customer = false AND p.role::text = ANY (p_roles)) $$;
REVOKE EXECUTE ON FUNCTION public.tiene_rol(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tiene_rol(text[]) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.es_servidor()
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT coalesce(auth.role(), '') = 'service_role' $$;

-- El saldo y el rol no se editan a mano desde el navegador.
CREATE OR REPLACE FUNCTION public.profiles_protege_trg()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;            -- servidor o mantenimiento
  IF NEW.balance IS DISTINCT FROM OLD.balance AND pg_trigger_depth() < 2 THEN
    RAISE EXCEPTION 'El saldo se modifica solo con pedidos y abonos';
  END IF;
  IF (NEW.role IS DISTINCT FROM OLD.role OR NEW.is_customer IS DISTINCT FROM OLD.is_customer)
     AND NOT public.tiene_rol('ADMIN','MANAGER') THEN
    RAISE EXCEPTION 'Sin permiso para cambiar roles';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS profiles_protege ON public.profiles;
CREATE TRIGGER profiles_protege BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_protege_trg();

-- ── Operaciones ─────────────────────────────────────────────────────────────
-- Registrar un abono. Bloquea la ficha (dos cobros a la vez no se pisan) y es idempotente por p_ref.
CREATE OR REPLACE FUNCTION public.registrar_abono(p_cliente uuid, p_monto numeric, p_metodo text, p_ref text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_saldo numeric; v_nombre text; v_id uuid;
BEGIN
  IF NOT (public.es_servidor() OR public.tiene_rol('ADMIN','MANAGER','WAITER')) THEN RAISE EXCEPTION 'No autorizado'; END IF;
  IF p_monto IS NULL OR p_monto <= 0 THEN RAISE EXCEPTION 'El importe tiene que ser mayor a cero'; END IF;
  SELECT coalesce(balance, 0), full_name INTO v_saldo, v_nombre FROM public.profiles WHERE id = p_cliente FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'El cliente no existe'; END IF;
  IF p_ref IS NOT NULL THEN
    SELECT id INTO v_id FROM public.orders WHERE ref_pago = p_ref;
    IF FOUND THEN RETURN jsonb_build_object('duplicado', true, 'id', v_id, 'saldo', v_saldo); END IF;
  END IF;
  IF round(p_monto, 2) > v_saldo THEN RAISE EXCEPTION 'El importe supera la deuda'; END IF;
  INSERT INTO public.orders (total, payment_method, status, paid, customer_id, customer_name, items, origen, order_type, ref_pago, created_by)
  VALUES (round(p_monto, 2), coalesce(nullif(p_metodo, ''), 'CASH'), 'entregado', true, p_cliente, v_nombre,
    jsonb_build_array(jsonb_build_object('id','cc-payment','name','Pago Cuenta Corriente','price',round(p_monto, 2),'quantity',1)),
    'local', 'pos', p_ref, auth.uid())
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('duplicado', false, 'id', v_id, 'saldo', v_saldo - round(p_monto, 2));
END $$;

-- Avanzar el estado. Solo hacia adelante; "listo" es retiro/mesa y "en_camino" es delivery.
CREATE OR REPLACE FUNCTION public.cambiar_estado_pedido(p_id uuid, p_estado text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE o public.orders%ROWTYPE; orden text[] := ARRAY['recibido','tomado','en_preparacion','listo','entregado']; v text := p_estado;
BEGIN
  IF NOT (public.es_servidor() OR public.is_staff()) THEN RAISE EXCEPTION 'No autorizado'; END IF;
  SELECT * INTO o FROM public.orders WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'El pedido no existe'; END IF;
  IF v NOT IN ('tomado','en_preparacion','listo','en_camino','entregado','cancelado') THEN RAISE EXCEPTION 'Estado inválido'; END IF;
  IF o.status = v THEN RETURN jsonb_build_object('estado', v, 'cambio', false); END IF;
  IF o.status IN ('entregado','cancelado','pending_payment') THEN RAISE EXCEPTION 'El pedido ya está %', o.status; END IF;
  IF v = 'cancelado' THEN
    IF NOT (public.es_servidor() OR public.tiene_rol('ADMIN','MANAGER','WAITER')) THEN RAISE EXCEPTION 'Sin permiso para cancelar'; END IF;
  ELSE
    IF v IN ('listo','en_camino') THEN v := CASE WHEN o.delivery_type = 'delivery' THEN 'en_camino' ELSE 'listo' END; END IF;
    IF o.status = v THEN RETURN jsonb_build_object('estado', v, 'cambio', false); END IF;
    IF array_position(orden, replace(v, 'en_camino', 'listo')) <= array_position(orden, replace(o.status, 'en_camino', 'listo')) THEN
      RAISE EXCEPTION 'El pedido ya avanzó a %', o.status;
    END IF;
  END IF;
  UPDATE public.orders SET status = v WHERE id = p_id;
  RETURN jsonb_build_object('estado', v, 'cambio', true);
END $$;

-- Cerrar una mesa y registrar la venta en un solo paso.
DROP FUNCTION IF EXISTS public.close_table_and_create_order(integer, numeric, text, text, boolean, uuid, uuid, text, numeric, jsonb, integer);
CREATE OR REPLACE FUNCTION public.close_table_and_create_order(
  p_table_id integer, p_total numeric, p_payment_method text, p_status text, p_paid boolean,
  p_waiter_id uuid DEFAULT NULL, p_customer_id uuid DEFAULT NULL, p_customer_name text DEFAULT NULL,
  p_discount numeric DEFAULT 0, p_items jsonb DEFAULT '[]'::jsonb, p_delivery_person_id integer DEFAULT NULL,
  p_cuenta_corriente boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_id uuid;
BEGIN
  IF NOT (public.es_servidor() OR public.tiene_rol('ADMIN','MANAGER','WAITER')) THEN RAISE EXCEPTION 'No autorizado'; END IF;
  IF p_cuenta_corriente AND p_customer_id IS NULL THEN RAISE EXCEPTION 'Falta el cliente'; END IF;
  INSERT INTO public.orders (table_id, total, payment_method, waiter_id, customer_id, customer_name, discount,
                             items, delivery_person_id, status, paid, cuenta_corriente, origen)
  VALUES (p_table_id, p_total, p_payment_method, p_waiter_id, p_customer_id, p_customer_name, p_discount,
          p_items, p_delivery_person_id, 'entregado', p_paid AND NOT p_cuenta_corriente, p_cuenta_corriente, 'local')
  RETURNING id INTO v_id;
  UPDATE public.salon_tables SET status = 'FREE', total = 0, items = '[]'::jsonb, updated_at = now() WHERE id = p_table_id;
  UPDATE public.kitchen_tickets SET status = 'DELIVERED'
   WHERE table_id = p_table_id AND p_table_id > 0 AND status NOT IN ('DELIVERED','CANCELLED');
  RETURN jsonb_build_object('order_id', v_id, 'success', true);
END $$;

-- Cobrar un pedido web sobre el mismo pedido: no se crea otra venta.
CREATE OR REPLACE FUNCTION public.cobrar_pedido_web(
  p_id uuid, p_total numeric, p_payment_method text, p_items jsonb, p_discount numeric DEFAULT 0,
  p_customer_id uuid DEFAULT NULL, p_cuenta_corriente boolean DEFAULT false,
  p_waiter_id uuid DEFAULT NULL, p_delivery_person_id integer DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE o public.orders%ROWTYPE;
BEGIN
  IF NOT (public.es_servidor() OR public.tiene_rol('ADMIN','MANAGER','WAITER')) THEN RAISE EXCEPTION 'No autorizado'; END IF;
  SELECT * INTO o FROM public.orders WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'El pedido no existe'; END IF;
  IF o.status IN ('cancelado','pending_payment') THEN RAISE EXCEPTION 'El pedido no se puede cobrar'; END IF;
  IF o.paid OR o.es_cc THEN RAISE EXCEPTION 'El pedido ya está cobrado o cargado a cuenta'; END IF;
  IF p_cuenta_corriente AND coalesce(p_customer_id, o.customer_id) IS NULL THEN RAISE EXCEPTION 'Falta el cliente'; END IF;
  UPDATE public.orders SET total = p_total, items = p_items, discount = p_discount,
    payment_method = CASE WHEN p_cuenta_corriente THEN 'CUENTA_CORRIENTE' ELSE p_payment_method END,
    cuenta_corriente = p_cuenta_corriente, paid = NOT p_cuenta_corriente,
    customer_id = coalesce(p_customer_id, o.customer_id),
    waiter_id = coalesce(p_waiter_id, o.waiter_id),
    delivery_person_id = coalesce(p_delivery_person_id, o.delivery_person_id),
    -- Pagar antes no saltea la preparación.
    status = CASE WHEN o.status IN ('listo','en_camino') THEN 'entregado' ELSE o.status END
  WHERE id = p_id;
  RETURN jsonb_build_object('order_id', p_id, 'success', true);
END $$;

CREATE OR REPLACE FUNCTION public.release_table_for_paid_order(p_order_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE o public.orders%ROWTYPE; n int := 0;
BEGIN
  IF NOT (public.es_servidor() OR public.tiene_rol('ADMIN','MANAGER','WAITER')) THEN RAISE EXCEPTION 'No autorizado'; END IF;
  SELECT * INTO o FROM public.orders WHERE id = p_order_id;
  IF o.table_id IS NULL OR o.paid IS NOT TRUE THEN RETURN jsonb_build_object('success', false); END IF;
  UPDATE public.salon_tables SET status = 'FREE', total = 0, items = '[]'::jsonb, updated_at = now()
   WHERE id = o.table_id AND status = 'OCCUPIED'
     AND (updated_at IS NULL OR updated_at <= o.created_at + interval '2 minutes');
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN jsonb_build_object('success', true, 'table_id', o.table_id, 'released', n > 0);
END $$;

CREATE OR REPLACE FUNCTION public.deduct_insumo_stock(p_insumo_id uuid, p_qty numeric)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT (public.es_servidor() OR public.is_staff()) THEN RAISE EXCEPTION 'No autorizado'; END IF;
  UPDATE public.insumos SET stock_actual = stock_actual - p_qty WHERE id = p_insumo_id;
END $$;

CREATE OR REPLACE FUNCTION public.registrar_compra(p_proveedor_id uuid, p_numero_factura text, p_metodo_pago text, p_observaciones text, p_items jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_id uuid; v_total numeric; it jsonb;
BEGIN
  IF NOT (public.es_servidor() OR public.tiene_rol('ADMIN','MANAGER')) THEN RAISE EXCEPTION 'No autorizado'; END IF;
  SELECT coalesce(sum((x->>'cantidad')::numeric * (x->>'precio_unitario')::numeric), 0) INTO v_total FROM jsonb_array_elements(p_items) x;
  INSERT INTO public.compras (proveedor_id, numero_factura, metodo_pago, total, observaciones)
  VALUES (p_proveedor_id, p_numero_factura, p_metodo_pago, v_total, p_observaciones) RETURNING id INTO v_id;
  FOR it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    INSERT INTO public.compras_detalle (compra_id, insumo_id, cantidad, precio_unitario)
    VALUES (v_id, (it->>'insumo_id')::uuid, (it->>'cantidad')::numeric, (it->>'precio_unitario')::numeric);
    UPDATE public.insumos SET stock_actual = stock_actual + (it->>'cantidad')::numeric,
      precio_ultima_compra = (it->>'precio_unitario')::numeric, updated_at = now() WHERE id = (it->>'insumo_id')::uuid;
  END LOOP;
  IF p_metodo_pago = 'cuenta_corriente' THEN
    UPDATE public.proveedores SET saldo_cc = saldo_cc + v_total, updated_at = now() WHERE id = p_proveedor_id;
  END IF;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.update_category_sales_count()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF jsonb_typeof(NEW.items) = 'array' AND NOT NEW.es_comanda THEN
    UPDATE public.categories c SET sales_count = coalesce(c.sales_count, 0) + v.n
    FROM (SELECT p.category_id, sum(coalesce((i->>'quantity')::numeric, 1))::bigint n
          FROM jsonb_array_elements(NEW.items) i JOIN public.products p ON p.name = i->>'name'
          GROUP BY p.category_id) v
    WHERE c.id = v.category_id;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_update_sales_count ON public.orders;
CREATE TRIGGER trg_update_sales_count AFTER INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.update_category_sales_count();

CREATE OR REPLACE FUNCTION public.ensure_loyalty_member()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.loyalty_members (user_id) VALUES (NEW.id) ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_ensure_loyalty_member ON auth.users;
CREATE TRIGGER trg_ensure_loyalty_member AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.ensure_loyalty_member();

CREATE OR REPLACE VIEW public.raw_products WITH (security_invoker = true) AS
  SELECT p.*, coalesce((SELECT sum(m.qty) FROM public.inventory_movements m WHERE m.raw_product_id = p.id), 0) AS current_stock
  FROM public.products p WHERE p.kind = 'raw';
CREATE OR REPLACE VIEW public.v_stock WITH (security_invoker = true) AS
  SELECT p.id, p.name, p.unit, p.min_stock, coalesce(sum(m.qty), 0) AS current_stock
  FROM public.products p LEFT JOIN public.inventory_movements m ON m.raw_product_id = p.id
  WHERE p.kind = 'raw' GROUP BY p.id, p.name, p.unit, p.min_stock;

-- ── 4. Cocina <-> pedido ────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.pedido_a_cocina_trg()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v text := CASE NEW.status WHEN 'en_preparacion' THEN 'PREPARING' WHEN 'listo' THEN 'READY'
  WHEN 'en_camino' THEN 'READY' WHEN 'entregado' THEN 'DELIVERED' WHEN 'cancelado' THEN 'CANCELLED' ELSE 'PENDING' END;
BEGIN
  UPDATE public.kitchen_tickets SET status = v WHERE order_id = NEW.id AND status IS DISTINCT FROM v;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS pedido_a_cocina ON public.orders;
CREATE TRIGGER pedido_a_cocina AFTER UPDATE OF status ON public.orders
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION public.pedido_a_cocina_trg();

CREATE OR REPLACE FUNCTION public.cocina_a_pedido_trg()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.orders o SET status = CASE NEW.status
      WHEN 'PREPARING' THEN 'en_preparacion'
      WHEN 'READY' THEN CASE WHEN o.delivery_type = 'delivery' THEN 'en_camino' ELSE 'listo' END
      ELSE 'entregado' END
  WHERE o.id = NEW.order_id AND (
       (NEW.status = 'PREPARING' AND o.status IN ('recibido','tomado'))
    OR (NEW.status = 'READY'     AND o.status IN ('recibido','tomado','en_preparacion'))
    OR (NEW.status = 'DELIVERED' AND o.status IN ('recibido','tomado','en_preparacion','listo','en_camino')));
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS cocina_a_pedido ON public.kitchen_tickets;
CREATE TRIGGER cocina_a_pedido AFTER UPDATE OF status ON public.kitchen_tickets
  FOR EACH ROW WHEN (NEW.order_id IS NOT NULL AND OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION public.cocina_a_pedido_trg();

-- ── 5. Informes ─────────────────────────────────────────────────────────────
-- Venta = pedido que no es abono, ni comanda de mesa, ni cancelado, ni pago online sin terminar.
CREATE OR REPLACE FUNCTION public.resumen_ventas(p_desde timestamptz, p_hasta timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE r jsonb;
BEGIN
  IF NOT (public.es_servidor() OR public.tiene_rol('ADMIN','MANAGER')) THEN RAISE EXCEPTION 'No autorizado'; END IF;
  WITH base AS (
    SELECT * FROM public.orders
    WHERE created_at >= p_desde AND created_at < p_hasta AND status NOT IN ('cancelado','pending_payment') AND NOT es_comanda),
  v AS (SELECT * FROM base WHERE NOT es_abono),
  a AS (SELECT * FROM base WHERE es_abono)
  SELECT jsonb_build_object(
    'ventas', (SELECT coalesce(sum(total), 0) FROM v),
    'cantidad', (SELECT count(*) FROM v),
    'cobrado', (SELECT coalesce(sum(total), 0) FROM v WHERE paid AND NOT es_cc),
    'a_cuenta', (SELECT coalesce(sum(total), 0) FROM v WHERE es_cc),
    'sin_cobrar', (SELECT coalesce(sum(total), 0) FROM v WHERE paid IS NOT TRUE AND NOT es_cc),
    'abonos', (SELECT coalesce(sum(total), 0) FROM a),
    'web', (SELECT jsonb_build_object('total', coalesce(sum(total), 0), 'cantidad', count(*)) FROM v WHERE origen = 'web'),
    'local', (SELECT jsonb_build_object('total', coalesce(sum(total), 0), 'cantidad', count(*)) FROM v WHERE origen <> 'web'),
    'medios', (SELECT coalesce(jsonb_agg(x ORDER BY x.total DESC), '[]') FROM (
        SELECT coalesce(payment_method, 'OTRO') AS medio, sum(total) AS total FROM base
        WHERE es_abono OR (paid AND NOT es_cc) GROUP BY 1) x),
    'productos', (SELECT coalesce(jsonb_agg(x ORDER BY x.cantidad DESC), '[]') FROM (
        SELECT i->>'name' AS nombre, sum(coalesce((i->>'quantity')::numeric, 1)) AS cantidad,
               sum(coalesce((i->>'quantity')::numeric, 1) * coalesce((i->>'price')::numeric, 0)) AS total
        FROM v CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(v.items) = 'array' THEN v.items ELSE '[]'::jsonb END) i
        WHERE coalesce(i->>'id', '') <> 'meta-customer' AND coalesce(i->>'is_meta', 'false') <> 'true'
          AND coalesce(i->>'category', '') <> 'METADATA' AND coalesce(i->>'name', '') <> ''
        GROUP BY 1 ORDER BY 2 DESC LIMIT 10) x),
    'dias', (SELECT coalesce(jsonb_agg(x ORDER BY x.dia), '[]') FROM (
        SELECT (created_at AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS dia, sum(total) AS total, count(*) AS cantidad
        FROM v GROUP BY 1) x),
    'adeudado', (SELECT coalesce(sum(balance), 0) FROM public.profiles WHERE balance > 0),
    'a_favor', (SELECT coalesce(-sum(balance), 0) FROM public.profiles WHERE balance < 0),
    'deudores', (SELECT count(*) FROM public.profiles WHERE balance > 0)
  ) INTO r;
  RETURN r;
END $$;

DO $$ DECLARE f regprocedure; BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN
    ('registrar_abono','cambiar_estado_pedido','close_table_and_create_order','cobrar_pedido_web',
     'release_table_for_paid_order','deduct_insumo_stock','registrar_compra','resumen_ventas') LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN
    ('orders_saldo_trg','profiles_protege_trg','pedido_a_cocina_trg','cocina_a_pedido_trg',
     'update_category_sales_count','ensure_loyalty_member','handle_new_user') LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
END $$;

-- ── 6. RLS ──────────────────────────────────────────────────────────────────
-- Se reemplazan TODAS las políticas de public en "bloom nuevo". Los pedidos de clientes entran por el
-- servidor (/api/orders): nadie puede insertar pedidos ni abonos directo desde el navegador.
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public' LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', r.policyname, r.tablename);
  END LOOP;
  FOR r IN SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.relname);
  END LOOP;
END $$;

CREATE POLICY ver ON public.profiles FOR SELECT TO authenticated USING (id = auth.uid() OR public.is_staff());
CREATE POLICY encargado ON public.profiles FOR ALL TO authenticated
  USING (public.tiene_rol('ADMIN','MANAGER')) WITH CHECK (public.tiene_rol('ADMIN','MANAGER'));
CREATE POLICY mozo_edita_clientes ON public.profiles FOR UPDATE TO authenticated
  USING (is_customer AND public.tiene_rol('WAITER')) WITH CHECK (is_customer AND public.tiene_rol('WAITER'));

CREATE POLICY ver ON public.orders FOR SELECT TO authenticated USING (customer_id = auth.uid() OR public.is_staff());
CREATE POLICY crear ON public.orders FOR INSERT TO authenticated WITH CHECK (public.tiene_rol('ADMIN','MANAGER','WAITER'));
CREATE POLICY editar ON public.orders FOR UPDATE TO authenticated
  USING (public.tiene_rol('ADMIN','MANAGER','WAITER')) WITH CHECK (public.tiene_rol('ADMIN','MANAGER','WAITER'));
CREATE POLICY borrar ON public.orders FOR DELETE TO authenticated USING (public.tiene_rol('ADMIN','MANAGER'));

CREATE POLICY ver ON public.payments_history FOR SELECT TO authenticated USING (profile_id = auth.uid() OR public.is_staff());
CREATE POLICY ver ON public.loyalty_members FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_staff());

-- Operación diaria: todo el personal.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['kitchen_tickets','salon_tables','pedidos_whatsapp'] LOOP
    EXECUTE format('CREATE POLICY personal ON public.%I FOR ALL TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff())', t);
  END LOOP;
  -- Carta: la ve cualquiera; la edita el encargado.
  FOREACH t IN ARRAY ARRAY['products','categories','app_settings','daily_promotions','product_addons'] LOOP
    EXECUTE format('CREATE POLICY publico_ve ON public.%I FOR SELECT TO anon, authenticated USING (true)', t);
    EXECUTE format('CREATE POLICY encargado ON public.%I FOR ALL TO authenticated USING (public.tiene_rol(''ADMIN'',''MANAGER'')) WITH CHECK (public.tiene_rol(''ADMIN'',''MANAGER''))', t);
  END LOOP;
  -- El personal consulta; el encargado edita.
  FOREACH t IN ARRAY ARRAY['insumos','recetas_insumos','recipes','inventory_movements','delivery_persons','staff','customers','productos'] LOOP
    EXECUTE format('CREATE POLICY personal_ve ON public.%I FOR SELECT TO authenticated USING (public.is_staff())', t);
    EXECUTE format('CREATE POLICY encargado ON public.%I FOR ALL TO authenticated USING (public.tiene_rol(''ADMIN'',''MANAGER'')) WITH CHECK (public.tiene_rol(''ADMIN'',''MANAGER''))', t);
  END LOOP;
  -- Plata del negocio: solo administración.
  FOREACH t IN ARRAY ARRAY['expenses','suppliers','supplier_purchases','supplier_payments','proveedores','compras','compras_detalle','gastos_fijos','staff_hours'] LOOP
    EXECUTE format('CREATE POLICY encargado ON public.%I FOR ALL TO authenticated USING (public.tiene_rol(''ADMIN'',''MANAGER'')) WITH CHECK (public.tiene_rol(''ADMIN'',''MANAGER''))', t);
  END LOOP;
END $$;
-- El POS descuenta stock al cobrar.
CREATE POLICY mozo_stock ON public.products FOR UPDATE TO authenticated
  USING (public.tiene_rol('WAITER')) WITH CHECK (public.tiene_rol('WAITER'));
-- push_subscriptions, os_api_log y pos_agent_*: sin políticas = solo service_role.

-- ── Realtime ────────────────────────────────────────────────────────────────
DO $$ DECLARE t text; BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH t IN ARRAY ARRAY['orders','kitchen_tickets','salon_tables'] LOOP
      IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
      END IF;
    END LOOP;
  END IF;
END $$;

COMMIT;
