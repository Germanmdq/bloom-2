import type { SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { avisarStaffPedidoNuevo } from "@/lib/push/server";

type PedidoParaCocina = {
  id: string;
  items: unknown;
  table_id?: number | null;
  delivery_type?: string | null;
  delivery_info?: string | null;
  payment_notes?: string | null;
};

/**
 * Manda el pedido a cocina, una sola vez. Un pedido con pago online llega recién cuando se aprueba el pago:
 * antes, cocina lo veía y el resto del sistema no, y quedaba sin que nadie pudiera tomarlo.
 */
export async function enviarACocina(db: SupabaseClient, o: PedidoParaCocina, nota?: string | null) {
  const { data: previa } = await db.from("kitchen_tickets").select("id").eq("order_id", o.id).limit(1).maybeSingle();
  if (previa) return;
  const notas = [
    o.delivery_type === "delivery" && o.delivery_info ? `Dirección: ${o.delivery_info}` : null,
    nota ?? o.payment_notes ?? null,
  ].filter(Boolean).join(" | ");
  const { error } = await db.from("kitchen_tickets").insert({
    order_id: o.id,
    table_id: o.table_id || 0,
    items: (Array.isArray(o.items) ? (o.items as any[]) : []).map((i) => ({ name: i.name, quantity: i.quantity, price: i.price })),
    status: "PENDING",
    notes: notas || null,
  });
  if (error) console.error("[cocina]", error.message);
  // Pedido que entra a cocina = pedido nuevo para el personal: aviso push (aunque no tengan Bloom a la vista).
  after(() => avisarStaffPedidoNuevo(db, o.id));
}
