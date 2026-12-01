import { NextResponse } from "next/server";
import { requireDashboardAdmin } from "@/lib/dashboard/require-admin-api";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Quién está en este dispositivo, para no volver a pedirle los datos. */
export async function GET() {
  if (await requireDashboardAdmin()) return NextResponse.json({ tipo: "personal" });
  const { data } = await (await createClient()).auth.getClaims();
  return NextResponse.json({ tipo: data?.claims ? "cliente" : null });
}
