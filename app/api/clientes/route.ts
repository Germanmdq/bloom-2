import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireDashboardAdmin } from "@/lib/dashboard/require-admin-api";
import { detalleCuenta, listarSaldos } from "@/lib/cuenta-corriente";

export const dynamic = "force-dynamic";

/** Lista de clientes con su saldo, o la ficha de uno (?clientId=). Solo lectura. */
export async function GET(req: Request) {
  if (!(await requireDashboardAdmin())) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  try {
    const db = await createClient();
    const clientId = new URL(req.url).searchParams.get("clientId");
    if (!clientId) return NextResponse.json({ clientes: await listarSaldos(db) });

    const [{ data: p, error }, cuenta] = await Promise.all([
      db.from("profiles").select("id, full_name, phone, default_address, coffee_stamps").eq("id", clientId).maybeSingle(),
      detalleCuenta(db, clientId),
    ]);
    if (error) throw new Error(error.message);
    if (!p) return NextResponse.json({ error: "Cliente no encontrado" }, { status: 404 });
    return NextResponse.json({
      id: p.id,
      nombre: p.full_name?.trim() || "Sin nombre",
      telefono: p.phone,
      direccion: p.default_address,
      sellos: p.coffee_stamps ?? 0,
      ...cuenta,
    });
  } catch (e) {
    console.error("[clientes]", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "No se pudieron leer las cuentas. Probá de nuevo." }, { status: 500 });
  }
}
