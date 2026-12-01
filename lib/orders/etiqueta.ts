/**
 * Cómo se nombra un pedido en pantalla, siempre igual: "Mesa 12", "Retiro · Ana", "Delivery · Ana".
 * Los ids internos (mesas virtuales como 5464571, uuid) nunca se muestran.
 */
export type ParaEtiqueta = {
  table_id?: number | string | null;
  delivery_type?: string | null;
  order_type?: string | null;
  origen?: string | null;
  customer_name?: string | null;
  items?: unknown;
};

/** Las mesas cargadas en el POS van del 1 al 99. Los números más altos son internos. */
export function mesaVisible(id: unknown): number | null {
  const n = Number(id);
  return Number.isInteger(n) && n >= 1 && n < 100 ? n : null;
}

export function nombreCliente(o: ParaEtiqueta): string {
  const meta = Array.isArray(o.items) ? (o.items as any[]).find((i) => i?.id === "meta-customer" || i?.is_meta)?.name : null;
  const nombre = String(o.customer_name || meta || "").replace(/^Cliente:\s*/i, "").trim();
  return /^(alias|mesa(\s*\/\s*pos)?\s*\d+|pedido web)$/i.test(nombre) ? "" : nombre;
}

export function etiquetaPedido(o: ParaEtiqueta): string {
  const nombre = nombreCliente(o);
  const tipo = String(o.order_type ?? "").toUpperCase();
  const con = (t: string) => (nombre ? `${t} · ${nombre}` : t);
  if (String(o.delivery_type ?? "").toLowerCase() === "delivery" || tipo === "DELIVERY") return con("Delivery");
  const mesa = mesaVisible(o.table_id);
  if (mesa) return `Mesa ${mesa}`;
  if (o.origen === "web" || tipo === "TAKEAWAY") return con("Retiro");
  return nombre || "Mostrador";
}

/** "#23", o vacío si el pedido no tiene número. */
export const numeroPedido = (o: { numero_dia?: number | null }) => (o.numero_dia ? `#${o.numero_dia}` : "");

/** Etiqueta de una comanda: usa su pedido web o, si la cargó el local, su mesa (`mesa` = fila de salon_tables). */
export function etiquetaComanda(t: { table_id?: number | null; orders?: ParaEtiqueta | null; mesa?: ParaEtiqueta | null }): string {
  return etiquetaPedido({ ...(t.orders ?? t.mesa ?? {}), table_id: t.table_id || t.orders?.table_id });
}
