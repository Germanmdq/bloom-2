"use client";

import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { enVivo } from "@/lib/supabase/en-vivo";
import { createClient } from "@/lib/supabase/client";

/** Reservas por confirmar, de hoy en adelante. Se actualiza en vivo y avisa cuando entra una nueva. */
export function useReservasPendientes() {
  return useQuery({
    queryKey: ["reservas-pendientes"],
    staleTime: 60_000,
    refetchInterval: 120_000,
    queryFn: async () => {
      const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
      const { count, error } = await createClient()
        .from("reservations")
        .select("id", { count: "exact", head: true })
        .eq("status", "PENDING")
        .gte("date", hoy);
      if (error) throw error;
      return count ?? 0;
    },
  });
}

/** Montar una sola vez en el panel. */
export function useAvisoReservas() {
  const queryClient = useQueryClient();
  useEffect(() => {
    const supabase = createClient();
    return enVivo(supabase, () => supabase
      .channel("reservas-panel")
      .on("postgres_changes", { event: "*", schema: "public", table: "reservations" }, (cambio) => {
        void queryClient.invalidateQueries({ queryKey: ["reservas-pendientes"] });
        void queryClient.invalidateQueries({ queryKey: ["reservas"] });
        if (cambio.eventType === "INSERT") {
          const r = cambio.new as { customer_name?: string; guests?: number; time?: string };
          toast.info("Nueva reserva", { description: `${r.customer_name}, ${r.guests} personas, ${r.time}`, duration: 10_000 });
        }
      })
      .subscribe());
  }, [queryClient]);
}
