-- ============================================================================
-- Número corto de pedido (#1, #2…), que se reinicia cada día (hora argentina).
-- SOLO para "bloom nuevo" (zcgctaqzqcpqopforttc). Transaccional y repetible. No borra filas.
-- ============================================================================
BEGIN;

ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS numero_dia integer;
COMMENT ON COLUMN public.orders.numero_dia IS 'Número que se muestra (#23). Se reinicia cada día. Solo pedidos web.';

-- Contador por día: dos pedidos a la vez nunca reciben el mismo número. Solo lo usa el trigger.
CREATE TABLE IF NOT EXISTS public.contador_pedidos (dia date PRIMARY KEY, ultimo integer NOT NULL);
ALTER TABLE public.contador_pedidos ENABLE ROW LEVEL SECURITY;

-- Pedidos web anteriores a este cambio.
WITH n AS (
  SELECT id, row_number() OVER (PARTITION BY (created_at AT TIME ZONE 'America/Argentina/Buenos_Aires')::date ORDER BY created_at, id) AS num
  FROM public.orders WHERE origen = 'web')
UPDATE public.orders o SET numero_dia = n.num FROM n WHERE n.id = o.id AND o.numero_dia IS NULL;
INSERT INTO public.contador_pedidos (dia, ultimo)
  SELECT (created_at AT TIME ZONE 'America/Argentina/Buenos_Aires')::date, max(numero_dia)
  FROM public.orders WHERE numero_dia IS NOT NULL GROUP BY 1
  ON CONFLICT (dia) DO UPDATE SET ultimo = greatest(public.contador_pedidos.ultimo, EXCLUDED.ultimo);

CREATE OR REPLACE FUNCTION public.orders_numero_trg()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.contador_pedidos AS c (dia, ultimo)
  VALUES ((now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date, 1)
  ON CONFLICT (dia) DO UPDATE SET ultimo = c.ultimo + 1
  RETURNING c.ultimo INTO NEW.numero_dia;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.orders_numero_trg() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS orders_numero ON public.orders;
CREATE TRIGGER orders_numero BEFORE INSERT ON public.orders
  FOR EACH ROW WHEN (NEW.origen = 'web') EXECUTE FUNCTION public.orders_numero_trg();

COMMIT;
