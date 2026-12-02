import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireDashboardAdmin } from "@/lib/dashboard/require-admin-api";

const MEDIOS = ["CASH", "CARD", "BANK_TRANSFER", "MERCADO_PAGO", "SANTANDER_RIO", "GETNET"];

/** Marcar pedido como pagado / impago / cuenta corriente (dashboard staff; RLS orders_staff_update). */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      orderId?: string;
      paid?: boolean;
      cuenta_corriente?: boolean;
      payment_method?: string;
    };
    if (!(await requireDashboardAdmin())) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
    const orderId = body.orderId?.trim();
    if (!orderId) {
      return NextResponse.json({ error: "orderId requerido" }, { status: 400 });
    }

    const patch: Record<string, any> = {};
    if (typeof body.paid === "boolean") {
      patch.paid = body.paid;
    }
    if (body.payment_method !== undefined) {
      if (!MEDIOS.includes(body.payment_method)) return NextResponse.json({ error: "Medio de pago inválido." }, { status: 400 });
      patch.payment_method = body.payment_method;
    }
    if (typeof body.cuenta_corriente === "boolean") {
      patch.cuenta_corriente = body.cuenta_corriente;
      // NO tocar payment_method — "CUENTA_CORRIENTE" no está en el ENUM de Postgres
    }
    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: "Falta qué cambiar." }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: userErr,
    } = await supabase.auth.getUser();
    if (userErr || !user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    if (patch.cuenta_corriente === true) {
      const { data: o } = await supabase.from("orders").select("customer_id").eq("id", orderId).maybeSingle();
      if (!o?.customer_id) return NextResponse.json({ error: "El pedido no tiene un cliente: no se puede cargar a una cuenta." }, { status: 400 });
    }

    // Un pedido a cuenta se paga con abonos (Clientes → Registrar pago), nunca marcándolo a mano.
    if (patch.paid === true) {
      const { data: actual } = await supabase.from("orders").select("es_cc").eq("id", orderId).maybeSingle();
      if (actual?.es_cc) {
        return NextResponse.json({ error: "Es un pedido a cuenta: registrá el pago desde Clientes." }, { status: 400 });
      }
    }

    const { data: cambiadas, error } = await supabase.from("orders").update(patch).eq("id", orderId).select("id");
    if (!error && !cambiadas?.length) return NextResponse.json({ error: "Sin permiso para cambiar este pedido." }, { status: 403 });

    if (error) {
      console.error("[orders/paid]", error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Cobrado: el stock del pedido se descuenta una sola vez (si ya se había descontado, no hace nada).
    if (patch.paid === true) {
      const { error: stockErr } = await supabase.rpc("cobrar_stock_pedido", { p_id: orderId });
      if (stockErr) console.error("[orders/paid] stock", stockErr.message);
    }

    // Si la orden se está marcando como pagada, intentar liberar la mesa de forma segura
    if (patch.paid === true) {
      await supabase.rpc('release_table_for_paid_order', { p_order_id: orderId })
        .then(({ data, error: rpcErr }) => {
          if (rpcErr) console.error("[orders/paid] release_table_for_paid_order error:", rpcErr.message);
          else console.log("[orders/paid] release_table result:", JSON.stringify(data));
        });
    }

    return NextResponse.json({ ok: true });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
