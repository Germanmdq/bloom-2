import { NextResponse } from "next/server";
import { esActivo } from "@/lib/orders/estados";
import { endpointValido } from "@/lib/push/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";

/** Guarda la suscripción push de un pedido activo. */
export async function POST(req: Request) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return NextResponse.json({ error: "No disponible." }, { status: 503 });
  const { orderId, subscription } = await req.json().catch(() => ({}));
  const { p256dh, auth } = subscription?.keys ?? {};
  if (
    typeof orderId !== "string" || !/^[0-9a-f-]{36}$/i.test(orderId) || !endpointValido(subscription?.endpoint) ||
    typeof p256dh !== "string" || typeof auth !== "string" || p256dh.length > 200 || auth.length > 100
  ) {
    return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  }

  const session = await createClient();
  const { data: { user } } = await session.auth.getUser();
  const svc = createServiceRoleClient();
  const { data: o } = await svc.from("orders").select("status, origen, customer_id").eq("id", orderId).maybeSingle();
  if (!o || o.origen !== "web" || !esActivo(o.status) || (o.customer_id && o.customer_id !== user?.id)) {
    return NextResponse.json({ error: "Pedido no disponible." }, { status: 404 });
  }

  const { count } = await svc.from("push_subscriptions").select("id", { count: "exact", head: true }).eq("order_id", orderId);
  if ((count ?? 0) >= 5) return NextResponse.json({ ok: true });
  const { error } = await svc
    .from("push_subscriptions")
    .upsert({ order_id: orderId, endpoint: subscription.endpoint, p256dh, auth }, { onConflict: "order_id,endpoint" });
  if (error) {
    console.error("[push/subscribe]", error.message);
    return NextResponse.json({ error: "No se pudo activar el aviso." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
