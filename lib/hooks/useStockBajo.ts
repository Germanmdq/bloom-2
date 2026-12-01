"use client";

import { useQuery } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";

/** Productos e insumos por debajo del mínimo. Se consulta como mucho cada 5 minutos, sin conexión en vivo. */
export function useStockBajo(enabled = true) {
  return useQuery({
    queryKey: ["stock-bajo"],
    enabled,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const db = createClient();
      const [productos, insumos] = await Promise.all([
        db.from("products").select("name, stock, min_stock").eq("track_stock", true).eq("active", true),
        db.from("insumos").select("nombre, stock_actual, stock_minimo").eq("activo", true),
      ]);
      if (productos.error || insumos.error) throw productos.error ?? insumos.error;
      return [
        ...productos.data.filter((p) => Number(p.stock) <= Number(p.min_stock || 0)).map((p) => p.name as string),
        ...insumos.data.filter((i) => Number(i.stock_actual) <= Number(i.stock_minimo || 0)).map((i) => i.nombre as string),
      ];
    },
  });
}
