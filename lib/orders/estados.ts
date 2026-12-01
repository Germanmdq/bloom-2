/**
 * Estados del pedido, en un solo lugar. La base los valida (orders_status_valido).
 * `pending_payment` es técnico: pago online sin terminar, todavía no es un pedido.
 */
export type EstadoPedido = "recibido" | "tomado" | "en_preparacion" | "listo" | "en_camino" | "entregado" | "cancelado";

const VIEJOS: Record<string, EstadoPedido> = {
  pending: "recibido",
  completed: "entregado",
  paid: "entregado",
  delivered: "entregado",
  cancelled: "cancelado",
  canceled: "cancelado",
};

export function normalizarEstado(status: unknown): EstadoPedido | "pending_payment" {
  const s = String(status ?? "recibido").trim().toLowerCase();
  return VIEJOS[s] ?? (s as EstadoPedido | "pending_payment");
}

export const esCancelado = (status: unknown) => normalizarEstado(status) === "cancelado";
export const esActivo = (status: unknown) =>
  ["recibido", "tomado", "en_preparacion", "listo", "en_camino"].includes(normalizarEstado(status));
export const esDelivery = (o: { delivery_type?: string | null }) => String(o.delivery_type ?? "").toLowerCase() === "delivery";

export const ESTADO_LABEL: Record<EstadoPedido, string> = {
  recibido: "Recibido",
  tomado: "Tomado",
  en_preparacion: "En preparación",
  listo: "Listo",
  en_camino: "En camino",
  entregado: "Entregado",
  cancelado: "Cancelado",
};

/** Pasos que ve el cliente según cómo recibe el pedido. */
export function pasosPedido(delivery: boolean): EstadoPedido[] {
  return ["recibido", "tomado", "en_preparacion", delivery ? "en_camino" : "listo", "entregado"];
}

export function mensajeCliente(estado: EstadoPedido, delivery: boolean): string {
  switch (estado) {
    case "recibido": return "¡Recibimos tu pedido!";
    case "tomado": return "¡Bloom tomó tu pedido!";
    case "en_preparacion": return "Lo estamos preparando";
    case "listo":
    case "en_camino": return delivery ? "Tu pedido va en camino" : "Pronto te lo alcanzamos";
    case "entregado": return "¡Listo, que lo disfrutes!";
    case "cancelado": return "Tu pedido fue cancelado";
  }
}

/** Próximo paso para el personal, o null si ya terminó. */
export function siguientePaso(status: unknown, delivery: boolean): { estado: EstadoPedido; boton: string } | null {
  switch (normalizarEstado(status)) {
    case "recibido": return { estado: "tomado", boton: "Tomar pedido" };
    case "tomado": return { estado: "en_preparacion", boton: "En preparación" };
    case "en_preparacion": return delivery ? { estado: "en_camino", boton: "En camino" } : { estado: "listo", boton: "Listo" };
    case "listo":
    case "en_camino": return { estado: "entregado", boton: "Entregado" };
    default: return null;
  }
}
