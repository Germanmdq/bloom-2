import { normalizePhone, PHONE_ERROR } from "@/lib/phone";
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

/** Corregir el teléfono de un cliente (con la sesión del personal: la base controla el rol). */
export async function PATCH(req: Request) {
  if (!(await requireDashboardAdmin())) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const { clientId, telefono } = await req.json().catch(() => ({}));
  const phone = normalizePhone(String(telefono ?? ""));
  if (typeof clientId !== "string" || !clientId) return NextResponse.json({ error: "Falta el cliente." }, { status: 400 });
  if (!phone) return NextResponse.json({ error: PHONE_ERROR }, { status: 400 });

  const db = await createClient();
  const { data: otros, error: otrosError } = await db.from("profiles").select("full_name").eq("tel_norm", phone).neq("id", clientId).limit(1);
  if (otrosError) return NextResponse.json({ error: "No se pudo revisar el teléfono." }, { status: 500 });
  if (otros.length > 0) {
    return NextResponse.json({ error: `Ese teléfono ya está en la ficha de ${otros[0].full_name?.trim() || "otra persona"}.` }, { status: 409 });
  }
  const { data, error } = await db.from("profiles").update({ phone }).eq("id", clientId).eq("is_customer", true).select("id");
  if (error) {
    console.error("[clientes] teléfono", error.message);
    return NextResponse.json({ error: "No se pudo guardar el teléfono." }, { status: 500 });
  }
  if (!data.length) return NextResponse.json({ error: "No tenés permiso para cambiarlo." }, { status: 403 });
  return NextResponse.json({ ok: true });
}
