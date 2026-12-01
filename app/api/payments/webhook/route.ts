import { enviarACocina } from "@/lib/orders/comanda";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { MercadoPagoConfig, MerchantOrder, Payment } from "mercadopago";
import { getMercadoPagoAccessToken } from "@/lib/mercadopago-access-token";
import { getSupabaseUrl } from "@/lib/supabase/env";
import { applyDebtPayment } from "@/lib/cuenta-corriente";

function parseNotificationPayload(raw: string, url: URL) {
  let topic = url.searchParams.get("topic") || url.searchParams.get("type");
  let resourceId = url.searchParams.get("id") || url.searchParams.get("data.id");

  if (raw.trim()) {
    if (raw.trim().startsWith("{")) {
      try {
        const j = JSON.parse(raw) as {
          type?: string;
          topic?: string;
          action?: string;
          data?: { id?: string | number };
        };
        topic = j.type || j.topic || j.action || topic;
        if (j.data?.id != null) resourceId = String(j.data.id);
      } catch {
        /* ignore */
      }
    } else {
      const p = new URLSearchParams(raw);
      topic = p.get("topic") || p.get("type") || topic;
      resourceId = p.get("id") || p.get("data.id") || resourceId;
    }
  }

  return { topic: topic?.toLowerCase() ?? "", resourceId };
}

type ApprovedPayment = { id: string; amount: number; currency: string | null; externalRef: string | null };

/** Marca el pedido como pagado SOLO si lo acreditado cubre el total del pedido. Idempotente. */
async function markOrderPaid(orderId: string, payment: { id: string; amount: number }) {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!serviceKey) {
    console.error("[payments/webhook] Falta SUPABASE_SERVICE_ROLE_KEY");
    return false;
  }
  const supabase = createClient(getSupabaseUrl(), serviceKey);

  const { data: orderData } = await supabase
    .from("orders")
    .select("id, customer_id, debt_payment_amount, total, status, paid, origen, items, table_id, delivery_type, delivery_info")
    .eq("id", orderId)
    .maybeSingle();
  if (!orderData) {
    console.error("[payments/webhook] pedido inexistente", orderId);
    return false;
  }
  if (orderData.paid === true) return true; // reintento de MP: ya procesado

  const expected = Number(orderData.total) || 0;
  if (payment.amount + 0.01 < expected) {
    console.error(`[payments/webhook] monto acreditado (${payment.amount}) menor al total del pedido (${expected}); no se marca pagado`, orderId);
    return false;
  }

  // Si el pago incluye deuda de cuenta corriente, esa parte va como abono (idempotente) y no como venta.
  const debtAmount = Math.min(Number(orderData.debt_payment_amount ?? 0), expected);
  const customerId = orderData.customer_id as string | null;
  let total = expected;
  if (debtAmount > 0 && customerId) {
    const result = await applyDebtPayment(supabase, customerId, debtAmount, {
      method: "MERCADO_PAGO",
      reference: `MP:pedido:${orderId}`,
    });
    if (result.status === "error") {
      console.error("[payments/webhook] deuda del pedido", result.message);
      return false;
    }
    if (result.status === "applied") total = Math.round((expected - result.applied) * 100) / 100;
    else if (result.status === "duplicate") {
      const { data: abono } = await supabase.from("orders").select("total").eq("ref_pago", `MP:pedido:${orderId}`).maybeSingle();
      total = Math.round((expected - (Number(abono?.total) || 0)) * 100) / 100;
    }
  }

  // Pedido web: recién ahora le llega al local. Cobro del POS: ya se entregó.
  const pendiente = orderData.status === "pending_payment";
  const { error } = await supabase
    .from("orders")
    .update({
      paid: true,
      total,
      ...(pendiente ? { status: orderData.origen === "web" ? "recibido" : "entregado" } : {}),
      payment_method: "MERCADO_PAGO",
      payment_notes: `Pagado vía Mercado Pago (pago ${payment.id})`,
    })
    .eq("id", orderId)
    .eq("paid", false);

  if (error) {
    console.error("[payments/webhook] update", error);
    return false;
  }
  if (pendiente && orderData.origen === "web") await enviarACocina(supabase, orderData, "Pagado con Mercado Pago");

  await supabase.rpc("release_table_for_paid_order", { p_order_id: orderId }).then(({ data, error: rpcErr }) => {
    if (rpcErr) console.error("[payments/webhook] release_table_for_paid_order error:", rpcErr.message);
    else console.log("[payments/webhook] release_table result:", JSON.stringify(data));
  });

  return true;
}

export async function GET() {
  return NextResponse.json({ ok: true }, { status: 200 });
}

export async function POST(request: NextRequest) {
  try {
    const accessToken = getMercadoPagoAccessToken();
    if (!accessToken) {
      console.error("[payments/webhook] sin MERCADOPAGO_ACCESS_TOKEN");
      return NextResponse.json({ ok: true }, { status: 200 });
    }

    const url = new URL(request.url);
    const raw = await request.text();
    const { topic, resourceId } = parseNotificationPayload(raw, url);
    if (!resourceId) return NextResponse.json({ ok: true }, { status: 200 });

    const mpConfig = new MercadoPagoConfig({ accessToken, options: { timeout: 10000 } });
    const paymentApi = new Payment(mpConfig);
    const toApproved = (p: any): ApprovedPayment | null =>
      p?.status === "approved"
        ? { id: String(p.id), amount: Number(p.transaction_amount) || 0, currency: p.currency_id ?? null, externalRef: p.external_reference ?? null }
        : null;

    // Siempre se consulta a Mercado Pago: nunca se confía en el cuerpo de la notificación.
    const approved: ApprovedPayment[] = [];
    let merchantOrderRef: string | undefined;
    let merchantOrderPaid = 0;

    if (topic === "merchant_order" || topic === "topic_merchant_order_wh") {
      const mo = await new MerchantOrder(mpConfig).get({ merchantOrderId: resourceId });
      merchantOrderRef = mo.external_reference ?? undefined;
      for (const pay of mo.payments ?? []) {
        if (pay.status !== "approved" || !pay.id) continue;
        const full = toApproved(await paymentApi.get({ id: String(pay.id) }));
        if (full) {
          approved.push(full);
          merchantOrderPaid += full.amount;
        }
      }
    } else {
      try {
        const one = toApproved(await paymentApi.get({ id: resourceId }));
        if (one) approved.push(one);
      } catch {
        /* id que no es un pago */
      }
    }

    for (const p of approved) {
      const ref = p.externalRef ?? merchantOrderRef ?? "";
      if (/^[0-9a-f-]{36}$/i.test(ref)) {
        // Para merchant_order se acumula lo acreditado entre todos los pagos aprobados de la orden.
        await markOrderPaid(ref, { id: p.id, amount: topic.includes("merchant_order") ? merchantOrderPaid : p.amount });
      }
    }

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (e) {
    console.error("[payments/webhook]", e);
    return NextResponse.json({ ok: true }, { status: 200 });
  }
}
