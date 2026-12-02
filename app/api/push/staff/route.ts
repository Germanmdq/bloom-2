import { NextResponse } from "next/server";
import { requireDashboardAdmin } from "@/lib/dashboard/require-admin-api";
import { endpointValido } from "@/lib/push/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";

/** Guarda la suscripción push de un navegador del personal, para avisarle de los pedidos nuevos. */
export async function POST(req: Request) {
  const staff = await requireDashboardAdmin();
  if (!staff) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return NextResponse.json({ error: "No disponible." }, { status: 503 });
  const { subscription } = await req.json().catch(() => ({}));
  const { p256dh, auth } = subscription?.keys ?? {};
  if (!endpointValido(subscription?.endpoint) || typeof p256dh !== "string" || typeof auth !== "string" || p256dh.length > 200 || auth.length > 100) {
    return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  }
  const { error } = await createServiceRoleClient()
    .from("push_staff")
    .upsert({ user_id: staff.id, endpoint: subscription.endpoint, p256dh, auth }, { onConflict: "endpoint" });
  if (error) {
    console.error("[push/staff]", error.message);
    return NextResponse.json({ error: "No se pudo activar el aviso." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
