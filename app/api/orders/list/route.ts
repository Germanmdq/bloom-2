import { NextResponse } from "next/server";
import { requireDashboardAdmin } from "@/lib/dashboard/require-admin-api";
import { createClient } from "@/lib/supabase/server";
import { traerTodo } from "@/lib/cuenta-corriente";

/**
 * Lista pedidos para el dashboard.
 * Identidad: sesión admin (mismo criterio que /dashboard). Datos: obligatorio service role (RLS no aplica a anon aquí).
 */
export async function GET(req: Request) {
  try {
    const adminUser = await requireDashboardAdmin();
    if (!adminUser) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const supabase = await createClient();
    const requestedDays = Number(new URL(req.url).searchParams.get("days") ?? 7);
    const historyDays = Number.isFinite(requestedDays)
      ? Math.min(365, Math.max(1, Math.round(requestedDays)))
      : 7;
    const fromDate = new Date();
    fromDate.setDate(fromDate.getDate() - historyDays);

    const pageSize = 1000;
    const maxRows = 20000;
    const data: any[] = [];

    const pagosPromesa = traerTodo<{ id: string; estado_pago: string; falta: number }>((a, b) =>
      supabase.from("v_cc_pedidos").select("id, estado_pago, falta").gte("created_at", fromDate.toISOString()).order("id").range(a, b),
    );
    pagosPromesa.catch(() => {}); // si falla, el error se informa abajo al esperarla

    for (let offset = 0; offset < maxRows; offset += pageSize) {
      const { data: page, error } = await supabase
        .from("orders")
        .select("id, numero_dia, table_id, total, items, created_at, customer_id, customer_name, customer_phone, order_type, delivery_type, delivery_info, delivery_person_id, status, paid, cuenta_corriente, payment_method, payment_notes, waiter_id, discount, cae, voucher_number, cae_expiration, origen, es_cc")
        .eq("es_abono", false)
        .eq("es_comanda", false)
        .not("status", "in", "(cancelado,pending_payment)")
        .gte("created_at", fromDate.toISOString())
        .order("created_at", { ascending: false })
        .order("id")
        .range(offset, offset + pageSize - 1);

      if (error) {
        console.error("Supabase API Error:", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      data.push(...(page ?? []));
      if (!page || page.length < pageSize) break;
    }

    // Un pedido a cuenta está pagado solo si lo cubren los abonos (misma vista que la ficha del cliente).
    const pagos = await pagosPromesa;
    const porId = new Map(pagos.map((p) => [p.id, p]));
    for (const o of data) {
      const p = porId.get(o.id);
      if (p) Object.assign(o, { estado_pago: p.estado_pago, falta: Number(p.falta) || 0 });
    }

    return NextResponse.json({ data }, { status: 200 });
  } catch (error) {
    console.error("Server Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
