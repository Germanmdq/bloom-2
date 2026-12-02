import { esDelivery } from "@/lib/orders/estados";

/** Pestañas de pedidos del panel: Salón (mesas y pedidos por QR) y Delivery (todo lo que es para llevar). */
export type Pestana = "salon" | "delivery";
export const PESTANA_CLAVE = "bloom_pestana_pedidos";
export const PESTANA_NOMBRE: Record<Pestana, string> = { salon: "Salón", delivery: "Delivery" };

/** A qué pestaña va un pedido web: mesa (QR del salón) o delivery. Un retiro viejo que siga abierto va a Delivery. */
export function pestanaDe(p: { delivery_type?: string | null; table_id?: number | null }): Pestana {
  if (esDelivery(p)) return "delivery";
  return p.table_id ? "salon" : "delivery";
}

/** Guarda la pestaña y avisa a la pantalla abierta (al aceptar un pedido desde el aviso). */
export function irAPestana(p: Pestana) {
  try { localStorage.setItem(PESTANA_CLAVE, p); } catch {}
  window.dispatchEvent(new Event("bloom-pestana"));
}
