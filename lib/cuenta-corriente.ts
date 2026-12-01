import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Cuenta corriente. Una sola fuente para panel, cliente, informes y Bloom OS:
 *  - cargo  = pedido a cuenta (orders.es_cc)
 *  - abono  = pedido con el ítem "cc-payment" (orders.es_abono), igual que en el sistema viejo
 *  - saldo  = profiles.balance, que SOLO mueve el trigger orders_saldo
 *  - estado de cada pedido = vista v_cc_pedidos (los abonos cubren primero lo más viejo)
 * Ningún código escribe profiles.balance.
 */

export const round2 = (n: number) => Math.round(n * 100) / 100;

export type EstadoPago = "impago" | "parcial" | "pagado";

export type PedidoCuenta = {
  id: string;
  created_at: string;
  total: number;
  pagado: number;
  falta: number;
  estado_pago: EstadoPago;
  items: Array<{ name: string; quantity: number }>;
};

export type Abono = { id: string; created_at: string; total: number; payment_method: string | null };

export type SaldoCliente = {
  id: string;
  nombre: string;
  telefono: string | null;
  saldo: number;
  /** saldo guardado − (pedidos − abonos). Distinto de 0 = no cuadra; se informa, no se corrige. */
  diferencia: number;
  cantidadPedidos: number;
  ultimoMovimiento: string | null;
};

const PAGINA = 1000;

/** Supabase devuelve como mucho 1000 filas por consulta. */
export async function traerTodo<T>(
  pagina: (desde: number, hasta: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await pagina(desde, desde + PAGINA - 1);
    if (error) throw new Error(error.message);
    filas.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGINA) return filas;
  }
}

export async function listarSaldos(db: SupabaseClient): Promise<SaldoCliente[]> {
  const filas = await traerTodo<any>((a, b) =>
    db
      .from("v_cc_saldos")
      .select("cliente_id, nombre, telefono, saldo, diferencia, cantidad_pedidos, ultimo_movimiento")
      .order("saldo", { ascending: false })
      .order("cliente_id")
      .range(a, b),
  );
  return filas.map((f) => ({
    id: f.cliente_id,
    nombre: f.nombre?.trim() || "Sin nombre",
    telefono: f.telefono,
    saldo: Number(f.saldo) || 0,
    diferencia: round2(Number(f.diferencia) || 0),
    cantidadPedidos: Number(f.cantidad_pedidos) || 0,
    ultimoMovimiento: f.ultimo_movimiento,
  }));
}

export async function detalleCuenta(db: SupabaseClient, clienteId: string) {
  const [saldoRes, pedidos, abonos] = await Promise.all([
    db.from("v_cc_saldos").select("saldo, diferencia").eq("cliente_id", clienteId).maybeSingle(),
    traerTodo<any>((a, b) =>
      db
        .from("v_cc_pedidos")
        .select("id, created_at, total, items, pagado, falta, estado_pago")
        .eq("cliente_id", clienteId)
        .order("created_at")
        .order("id")
        .range(a, b),
    ),
    traerTodo<any>((a, b) =>
      db
        .from("orders")
        .select("id, created_at, total, payment_method")
        .eq("customer_id", clienteId)
        .eq("es_abono", true)
        .neq("status", "cancelado")
        .order("created_at", { ascending: false })
        .order("id")
        .range(a, b),
    ),
  ]);
  if (saldoRes.error) throw new Error(saldoRes.error.message);
  return {
    saldo: Number(saldoRes.data?.saldo) || 0,
    diferencia: round2(Number(saldoRes.data?.diferencia) || 0),
    pedidos: pedidos.map(
      (p): PedidoCuenta => ({
        id: p.id,
        created_at: p.created_at,
        total: Number(p.total) || 0,
        pagado: Number(p.pagado) || 0,
        falta: Number(p.falta) || 0,
        estado_pago: p.estado_pago,
        items: (Array.isArray(p.items) ? p.items : [])
          .filter((i: any) => i?.id !== "meta-customer" && !i?.is_meta)
          .map((i: any) => ({ name: String(i?.name ?? ""), quantity: Number(i?.quantity) || 1 })),
      }),
    ),
    abonos: abonos.map((a): Abono => ({ ...a, total: Number(a.total) || 0 })),
  };
}

export async function getDebtState(svc: SupabaseClient, customerId: string) {
  const { data, error } = await svc.from("profiles").select("balance, full_name").eq("id", customerId).maybeSingle();
  if (error) throw new Error(error.message);
  const stored = Number(data?.balance) || 0;
  return {
    exists: Boolean(data),
    name: (data?.full_name as string | null) ?? null,
    stored,
    effective: round2(Math.max(0, stored)),
  };
}

export type ApplyResult =
  | { status: "applied"; applied: number; excess: number; remaining: number }
  | { status: "duplicate" }
  | { status: "no_debt"; excess: number }
  | { status: "error"; message: string };

/** Registra un abono (atómico e idempotente por `reference`). Lo que supere la deuda se informa en `excess`. */
export async function applyDebtPayment(
  svc: SupabaseClient,
  customerId: string,
  amount: number,
  opts: { method: string; reference: string },
): Promise<ApplyResult> {
  try {
    const { data: previo, error: previoError } = await svc.from("orders").select("id").eq("ref_pago", opts.reference).maybeSingle();
    if (previoError) return { status: "error", message: previoError.message };
    if (previo) return { status: "duplicate" };

    const state = await getDebtState(svc, customerId);
    if (!state.exists) return { status: "error", message: "Cliente inexistente" };
    if (state.effective <= 0) return { status: "no_debt", excess: round2(amount) };

    const applied = round2(Math.min(amount, state.effective));
    const { data, error } = await svc.rpc("registrar_abono", {
      p_cliente: customerId,
      p_monto: applied,
      p_metodo: opts.method,
      p_ref: opts.reference,
    });
    if (error) return { status: "error", message: error.message };
    if (data?.duplicado) return { status: "duplicate" };
    return { status: "applied", applied, excess: round2(amount - applied), remaining: Number(data?.saldo) || 0 };
  } catch (e) {
    return { status: "error", message: e instanceof Error ? e.message : "Error" };
  }
}
