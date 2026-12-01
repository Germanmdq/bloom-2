import type { SupabaseClient } from "@supabase/supabase-js";
import { detalleCuenta } from "@/lib/cuenta-corriente";
import { esCancelado } from "@/lib/orders/estados";

const METODO: Record<string, string> = {
  GETNET: "Getnet", MERCADO_PAGO: "Mercado Pago", CASH: "efectivo", CARD: "tarjeta", SANTANDER_RIO: "Santander",
  TRANSFER: "transferencia", BANK_TRANSFER: "transferencia", SIMULADO: "demo",
};

export type EstadoPagoCliente = "pagado" | "pendiente" | "parcial" | "cancelado";

export type CuentaCliente = {
  balance: number;
  orders: Array<{
    id: string;
    createdAt: string;
    total: number;
    paymentStatus: EstadoPagoCliente;
    paidAmount: number;
    onAccount: boolean;
    items: Array<{ name: string; quantity: number }>;
  }>;
  movements: Array<{ id: string; date: string; type: "cargo" | "pago"; amount: number; detail: string }>;
};

/**
 * Lo que ve un cliente de su cuenta. Lo usan /api/cuenta (el cliente) y /api/clientes/vista (el personal,
 * "Ver como lo ve el cliente"): al ser el mismo código, siempre muestran lo mismo.
 */
export async function cuentaDelCliente(db: SupabaseClient, clienteId: string): Promise<CuentaCliente> {
  const [pedidos, cuenta] = await Promise.all([
    db
      .from("orders")
      .select("id, created_at, total, items, status, paid, es_cc")
      .eq("customer_id", clienteId)
      .eq("es_abono", false)
      .neq("status", "pending_payment")
      .order("created_at", { ascending: false })
      .limit(50),
    detalleCuenta(db, clienteId),
  ]);
  if (pedidos.error) throw new Error(pedidos.error.message);

  const enCuenta = new Map(cuenta.pedidos.map((p) => [p.id, p]));
  return {
    balance: cuenta.saldo,
    orders: (pedidos.data ?? []).map((o) => {
      const total = Number(o.total) || 0;
      const cc = enCuenta.get(o.id);
      const paymentStatus: EstadoPagoCliente = esCancelado(o.status)
        ? "cancelado"
        : cc
          ? cc.estado_pago === "impago" ? "pendiente" : cc.estado_pago
          : o.paid ? "pagado" : "pendiente";
      return {
        id: o.id as string,
        createdAt: o.created_at as string,
        total,
        paymentStatus,
        paidAmount: cc ? cc.pagado : o.paid ? total : 0,
        onAccount: Boolean(o.es_cc),
        items: (Array.isArray(o.items) ? (o.items as any[]) : [])
          .filter((i) => i?.id !== "meta-customer" && !i?.is_meta)
          .map((i) => ({ name: String(i?.name ?? ""), quantity: Number(i?.quantity) || 1 })),
      };
    }),
    movements: [
      ...cuenta.pedidos.map((p) => ({ id: `o-${p.id}`, date: p.created_at, type: "cargo" as const, amount: p.total, detail: "Pedido a cuenta" })),
      ...cuenta.abonos.map((a) => ({ id: `a-${a.id}`, date: a.created_at, type: "pago" as const, amount: a.total, detail: `Pago (${METODO[String(a.payment_method)] ?? "otro medio"})` })),
    ]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 100),
  };
}
