import { after, NextResponse } from "next/server";
import { requireDashboardAdmin } from "@/lib/dashboard/require-admin-api";
import { esDelivery, type EstadoPedido } from "@/lib/orders/estados";
import { avisarEstado } from "@/lib/push/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";

/** Avanza o cancela un pedido. La base valida el rol y que no vuelva para atrás; la cocina se sincroniza sola. */
export async function POST(req: Request) {
  if (!(await requireDashboardAdmin())) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const { orderId, estado } = await req.json().catch(() => ({}));
  if (typeof orderId !== "string" || typeof estado !== "string") {
    return NextResponse.json({ error: "Faltan datos." }, { status: 400 });
  }

  const db = await createClient();
  const { data, error } = await db.rpc("cambiar_estado_pedido", { p_id: orderId, p_estado: estado });
  if (error) {
    const conocido = error.code === "P0001";
    if (!conocido) console.error("[orders/estado]", error.message);
    return NextResponse.json({ error: conocido ? error.message : "No se pudo cambiar el estado." }, { status: conocido ? 409 : 500 });
  }

  if (data?.cambio && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    after(async () => {
      const svc = createServiceRoleClient();
      const { data: o } = await svc.from("orders").select("delivery_type").eq("id", orderId).maybeSingle();
      await avisarEstado(svc, orderId, data.estado as EstadoPedido, esDelivery(o ?? {}));
    });
  }
  return NextResponse.json({ ok: true, estado: data?.estado });
}
