import { mesaVisible } from "@/lib/orders/etiqueta";
import { esDelivery, normalizarEstado, type EstadoPedido } from "@/lib/orders/estados";

/** Columnas que necesita `pedidoParaCliente`. */
export const COLS_PEDIDO_CLIENTE =
  "id, numero_dia, status, total, items, table_id, delivery_type, created_at, estados_hora, origen, customer_id";

export type PedidoCliente = {
  id: string;
  numero: number | null;
  mesa: number | null;
  estado: EstadoPedido;
  delivery: boolean;
  total: number;
  creado: string;
  horas: Record<string, string>;
  items: Array<{ name: string; quantity: number }>;
};

/** Lo que se le muestra al cliente de un pedido: sin teléfono, nombre ni dirección. */
export function pedidoParaCliente(o: any): PedidoCliente {
  return {
    id: o.id,
    numero: o.numero_dia ?? null,
    mesa: mesaVisible(o.table_id),
    estado: normalizarEstado(o.status) as EstadoPedido,
    delivery: esDelivery(o),
    total: Number(o.total) || 0,
    creado: o.created_at,
    horas: o.estados_hora ?? {},
    items: (Array.isArray(o.items) ? o.items : [])
      .filter((i: any) => i?.id !== "meta-customer" && !i?.is_meta)
      .map((i: any) => ({ name: `${String(i?.name ?? "")}${i?.gratis ? " (gratis)" : ""}`, quantity: Number(i?.quantity) || 1 })),
  };
}
