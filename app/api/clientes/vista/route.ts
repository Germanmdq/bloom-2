import { NextResponse } from "next/server";
import { cuentaDelCliente } from "@/lib/cuenta-cliente";
import { requireDashboardAdmin } from "@/lib/dashboard/require-admin-api";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** "Ver como lo ve el cliente": solo lectura y con la sesión del personal (no se entra a la cuenta del cliente). */
export async function GET(req: Request) {
  if (!(await requireDashboardAdmin())) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const id = new URL(req.url).searchParams.get("clientId") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Cliente inválido" }, { status: 400 });
  try {
    return NextResponse.json(await cuentaDelCliente(await createClient(), id));
  } catch (e) {
    console.error("[clientes/vista]", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "No se pudo leer la cuenta. Probá de nuevo." }, { status: 500 });
  }
}
