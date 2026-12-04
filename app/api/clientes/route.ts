import { normalizePhone, PHONE_ERROR } from "@/lib/phone";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireDashboardAdmin } from "@/lib/dashboard/require-admin-api";
import { detalleCuenta, listarSaldos } from "@/lib/cuenta-corriente";
import { fidelidadDeCliente } from "@/lib/fidelidad";

export const dynamic = "force-dynamic";

/** Lista de clientes con su saldo, o la ficha de uno (?clientId=). Solo lectura. */
export async function GET(req: Request) {
  if (!(await requireDashboardAdmin())) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  try {
    const db = await createClient();
    const clientId = new URL(req.url).searchParams.get("clientId");
    if (!clientId) return NextResponse.json({ clientes: await listarSaldos(db) });

    const [{ data: p, error }, cuenta, fidelidad] = await Promise.all([
      db.from("profiles").select("id, full_name, phone, default_address, cuit, birthdate").eq("id", clientId).maybeSingle(),
      detalleCuenta(db, clientId),
      fidelidadDeCliente(db, clientId),
    ]);
    if (error) throw new Error(error.message);
    if (!p) return NextResponse.json({ error: "Cliente no encontrado" }, { status: 404 });
    return NextResponse.json({
      id: p.id,
      nombre: p.full_name?.trim() || "Sin nombre",
      telefono: p.phone,
      direccion: p.default_address,
      cuit: p.cuit,
      nacimiento: p.birthdate,
      // Café gratis: cafés hacia el próximo gratis y gratis disponibles (lib/fidelidad.ts).
      sellos: fidelidad.progreso,
      cafesGratis: fidelidad.disponibles,
      ...cuenta,
    });
  } catch (e) {
    console.error("[clientes]", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "No se pudieron leer las cuentas. Probá de nuevo." }, { status: 500 });
  }
}

/** Editar datos de un cliente: solo los campos enviados (con la sesión del personal: la base controla el rol). */
export async function PATCH(req: Request) {
  if (!(await requireDashboardAdmin())) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const { clientId, ...b } = await req.json().catch(() => ({}));
  if (typeof clientId !== "string" || !clientId) return NextResponse.json({ error: "Falta el cliente." }, { status: 400 });

  const texto = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max) || null;
  const cambios: Record<string, string | null> = {};
  if (b.nombre !== undefined) cambios.full_name = texto(b.nombre, 120);
  if (b.cuit !== undefined) cambios.cuit = texto(b.cuit, 20);
  if (b.direccion !== undefined) cambios.default_address = texto(b.direccion, 300);
  if (b.nacimiento !== undefined) {
    cambios.birthdate = texto(b.nacimiento, 10);
    if (cambios.birthdate && !/^\d{4}-\d{2}-\d{2}$/.test(cambios.birthdate)) return NextResponse.json({ error: "La fecha no es válida." }, { status: 400 });
  }
  if (b.nombre !== undefined && !cambios.full_name) return NextResponse.json({ error: "El nombre no puede estar vacío." }, { status: 400 });

  const db = await createClient();
  if (b.telefono !== undefined) {
    const phone = normalizePhone(String(b.telefono ?? ""));
    if (!phone) return NextResponse.json({ error: PHONE_ERROR }, { status: 400 });
    const { data: otros, error: otrosError } = await db.from("profiles").select("full_name").eq("tel_norm", phone).neq("id", clientId).limit(1);
    if (otrosError) return NextResponse.json({ error: "No se pudo revisar el teléfono." }, { status: 500 });
    if (otros.length > 0) {
      return NextResponse.json({ error: `Ese teléfono ya está en la ficha de ${otros[0].full_name?.trim() || "otra persona"}.` }, { status: 409 });
    }
    cambios.phone = phone;
  }
  if (Object.keys(cambios).length === 0) return NextResponse.json({ ok: true });

  const { data, error } = await db.from("profiles").update(cambios).eq("id", clientId).eq("is_customer", true).select("id");
  if (error) {
    console.error("[clientes] editar", error.message);
    return NextResponse.json({ error: "No se pudieron guardar los datos." }, { status: 500 });
  }
  if (!data.length) return NextResponse.json({ error: "No tenés permiso para cambiarlo." }, { status: 403 });
  return NextResponse.json({ ok: true });
}
