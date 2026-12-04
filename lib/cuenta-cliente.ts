import type { SupabaseClient } from "@supabase/supabase-js";
import { detalleCuenta } from "@/lib/cuenta-corriente";
import { esActivo, normalizarEstado, type EstadoPedido } from "@/lib/orders/estados";
import { COLS_PEDIDO_CLIENTE, pedidoParaCliente, type PedidoCliente } from "@/lib/orders/para-cliente";
import { formatPhone } from "@/lib/phone";

const METODO: Record<string, string> = {
  GETNET: "Getnet", MERCADO_PAGO: "Mercado Pago", CASH: "efectivo", CARD: "tarjeta", SANTANDER_RIO: "Santander",
  TRANSFER: "transferencia", BANK_TRANSFER: "transferencia", SIMULADO: "demo",
};

export type CuentaCliente = {
  profile: { fullName: string; phone: string; phoneFormatted: string; address: string };
  activo: PedidoCliente | null;
  balance: number;
  loyalty: { progreso: number; faltan: number; tieneGratis: boolean };
  orders: Array<{
    id: string;
    createdAt: string;
    total: number;
    estado: EstadoPedido | "pending_payment";
    items: Array<{ name: string; quantity: number }>;
  }>;
  movements: Array<{ id: string; date: string; type: "cargo" | "pago"; amount: number; detail: string }>;
};

/**
 * Lo que ve un cliente de su cuenta. Lo usan /api/cuenta (el cliente) y /api/clientes/vista (el personal,
 * "Ver como lo ve el cliente"): al ser el mismo código, siempre muestran lo mismo.
 */
export async function cuentaDelCliente(db: SupabaseClient, clienteId: string): Promise<CuentaCliente> {
  const [perfil, pedidos, cuenta] = await Promise.all([
    db.from("profiles").select("full_name, phone, default_address").eq("id", clienteId).maybeSingle(),
    db
      .from("orders")
      .select(COLS_PEDIDO_CLIENTE)
      .eq("customer_id", clienteId)
      .eq("es_abono", false)
      .order("created_at", { ascending: false })
      .limit(50),
    detalleCuenta(db, clienteId),
  ]);
  if (perfil.error || pedidos.error) throw new Error((perfil.error ?? pedidos.error)!.message);

  const filas = pedidos.data ?? [];
  const hace24h = Date.now() - 24 * 3600_000;
  const activo = filas.find((o) => o.origen === "web" && esActivo(o.status) && new Date(o.created_at).getTime() > hace24h);
  const validos = filas.filter((o) => {
    const st = normalizarEstado(o.status);
    return st !== "cancelado" && st !== "pending_payment";
  }).length;
  const progreso = validos % 11;
  const tieneGratis = progreso === 10;
  const faltan = tieneGratis ? 0 : 10 - progreso;
  return {
    profile: {
      fullName: perfil.data?.full_name ?? "",
      phone: perfil.data?.phone ?? "",
      phoneFormatted: formatPhone(perfil.data?.phone),
      address: perfil.data?.default_address ?? "",
    },
    activo: activo ? pedidoParaCliente(activo) : null,
    balance: cuenta.saldo,
    loyalty: { progreso, faltan, tieneGratis },
    orders: filas.map((o) => ({
      id: o.id as string,
      createdAt: o.created_at as string,
      total: Number(o.total) || 0,
      // Un pago online sin terminar se muestra como tal: no puede parecer que el pedido no existe.
      estado: normalizarEstado(o.status),
      items: pedidoParaCliente(o).items,
    })),
    movements: [
      ...cuenta.pedidos.map((p) => ({ id: `o-${p.id}`, date: p.created_at, type: "cargo" as const, amount: p.total, detail: "Pedido a cuenta" })),
      ...cuenta.abonos.map((a) => ({ id: `a-${a.id}`, date: a.created_at, type: "pago" as const, amount: a.total, detail: `Pago (${METODO[String(a.payment_method)] ?? "otro medio"})` })),
    ]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 100),
  };
}
