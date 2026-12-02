import { esDelivery } from "@/lib/orders/estados";

/** Pestañas de pedidos del panel: Salón (mesas y pedidos por QR), Retiro y Delivery. */
export type Pestana = "salon" | "retiro" | "delivery";
export const PESTANA_CLAVE = "bloom_pestana_pedidos";
export const PESTANA_NOMBRE: Record<Pestana, string> = { salon: "Salón", retiro: "Retiro", delivery: "Delivery" };

/** A qué pestaña va un pedido web: delivery, mesa (QR del salón) o retiro. */
export function pestanaDe(p: { delivery_type?: string | null; table_id?: number | null }): Pestana {
  if (esDelivery(p)) return "delivery";
  return p.table_id ? "salon" : "retiro";
}

/** Guarda la pestaña y avisa a la pantalla abierta (al aceptar un pedido desde el aviso). */
export function irAPestana(p: Pestana) {
  try { localStorage.setItem(PESTANA_CLAVE, p); } catch {}
  window.dispatchEvent(new Event("bloom-pestana"));
}
