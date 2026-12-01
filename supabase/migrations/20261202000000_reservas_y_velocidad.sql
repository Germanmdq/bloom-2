-- ============================================================================
-- Reservas y velocidad. SOLO para "bloom nuevo" (zcgctaqzqcpqopforttc), después de 20261201000000.
-- Transaccional y repetible. No borra filas.
-- ============================================================================
BEGIN;

-- ── Reservas ────────────────────────────────────────────────────────────────
-- customer_id sin clave foránea a propósito: la sincronización reemplaza los usuarios y las reservas se conservan.
CREATE TABLE IF NOT EXISTS public.reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid DEFAULT auth.uid(),
  customer_name text NOT NULL CHECK (length(trim(customer_name)) BETWEEN 1 AND 120),
  customer_phone text NOT NULL CHECK (length(customer_phone) BETWEEN 6 AND 40),
  date date NOT NULL,
  time text NOT NULL CHECK (time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  guests integer NOT NULL DEFAULT 2 CHECK (guests BETWEEN 1 AND 30),
  notes text CHECK (length(notes) <= 500),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','CONFIRMED','CANCELLED')),
  created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS reservations_fecha_idx ON public.reservations (date, time);
CREATE INDEX IF NOT EXISTS reservations_cliente_idx ON public.reservations (customer_id);
ALTER TABLE public.reservations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ver ON public.reservations;
DROP POLICY IF EXISTS crear ON public.reservations;
DROP POLICY IF EXISTS personal ON public.reservations;
CREATE POLICY ver ON public.reservations FOR SELECT TO authenticated
  USING (customer_id = (SELECT auth.uid()) OR (SELECT public.is_staff()));
CREATE POLICY crear ON public.reservations FOR INSERT TO authenticated
  WITH CHECK (customer_id = (SELECT auth.uid()) AND status = 'PENDING'
    AND date >= (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date);
CREATE POLICY personal ON public.reservations FOR ALL TO authenticated
  USING ((SELECT public.is_staff())) WITH CHECK ((SELECT public.is_staff()));

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'reservations') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.reservations;
  END IF;
END $$;

-- ── RLS: el permiso se calcula una vez por consulta, no una vez por fila ────
DO $$ DECLARE r record; u text; w text; BEGIN
  FOR r IN SELECT tablename, policyname, qual, with_check FROM pg_policies
           WHERE schemaname = 'public' AND tablename <> 'reservations' LOOP
    u := r.qual; w := r.with_check;
    IF coalesce(u, '') || coalesce(w, '') !~* 'select' THEN
      u := regexp_replace(u, '((?:public\.)?is_staff\(\)|(?:public\.)?tiene_rol\([^()]*(?:\[[^]]*\])?[^()]*\)|auth\.uid\(\))', '(SELECT \1)', 'g');
      w := regexp_replace(w, '((?:public\.)?is_staff\(\)|(?:public\.)?tiene_rol\([^()]*(?:\[[^]]*\])?[^()]*\)|auth\.uid\(\))', '(SELECT \1)', 'g');
      IF u IS DISTINCT FROM r.qual OR w IS DISTINCT FROM r.with_check THEN
        EXECUTE format('ALTER POLICY %I ON public.%I', r.policyname, r.tablename)
          || CASE WHEN u IS NOT NULL THEN format(' USING (%s)', u) ELSE '' END
          || CASE WHEN w IS NOT NULL THEN format(' WITH CHECK (%s)', w) ELSE '' END;
      END IF;
    END IF;
  END LOOP;
END $$;

-- ── Índices para lo que el panel consulta todo el tiempo ────────────────────
CREATE INDEX IF NOT EXISTS orders_web_idx ON public.orders (status, created_at) WHERE origen = 'web';
CREATE INDEX IF NOT EXISTS orders_cliente_fecha_idx ON public.orders (customer_id, created_at DESC) WHERE customer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS salon_tables_ocupadas_idx ON public.salon_tables (id) WHERE status = 'OCCUPIED';
CREATE INDEX IF NOT EXISTS kitchen_tickets_abiertos_idx ON public.kitchen_tickets (created_at) WHERE status IN ('PENDING','PREPARING','READY');
CREATE INDEX IF NOT EXISTS kitchen_tickets_pedido_idx ON public.kitchen_tickets (order_id);
CREATE INDEX IF NOT EXISTS kitchen_tickets_mesa_idx ON public.kitchen_tickets (table_id);
CREATE INDEX IF NOT EXISTS products_categoria_idx ON public.products (category_id);
CREATE INDEX IF NOT EXISTS recetas_insumos_insumo_idx ON public.recetas_insumos (insumo_id);

-- ── Stock al cobrar: una sola llamada para todo el pedido ───────────────────
-- Antes eran de 3 a 4 viajes (o más) por producto. p_web: /api/orders ya descontó los productos con control de stock.
CREATE OR REPLACE FUNCTION public.descontar_stock_venta(p_items jsonb, p_web boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT (public.es_servidor() OR public.tiene_rol('ADMIN','MANAGER','WAITER')) THEN RAISE EXCEPTION 'No autorizado'; END IF;
  WITH venta AS (
    SELECT (i->>'id')::uuid AS id, sum((i->>'quantity')::numeric) AS cant
    FROM jsonb_array_elements(p_items) i
    WHERE i->>'id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      AND (i->>'quantity') ~ '^[0-9]+(\.[0-9]+)?$'
    GROUP BY 1),
  prod AS (
    UPDATE public.products p SET stock = coalesce(p.stock, 0) - v.cant, vendidos = coalesce(p.vendidos, 0) + v.cant::integer
    FROM venta v WHERE p.id = v.id AND NOT (p_web AND coalesce(p.track_stock, false)))
  UPDATE public.insumos s SET stock_actual = coalesce(s.stock_actual, 0) - u.cant
  FROM (SELECT r.insumo_id, sum(r.qty * v.cant) AS cant
        FROM venta v JOIN public.recetas_insumos r ON r.menu_product_id = v.id GROUP BY 1) u
  WHERE s.id = u.insumo_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.descontar_stock_venta(jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.descontar_stock_venta(jsonb, boolean) TO authenticated, service_role;

COMMIT;
ANALYZE public.orders, public.profiles, public.salon_tables, public.kitchen_tickets, public.products;
