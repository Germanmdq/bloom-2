import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { formatPhone, normalizePhone, PHONE_ERROR } from "@/lib/phone";
import { cuentaDelCliente } from "@/lib/cuenta-cliente";
import { getnetConfig, simulationEnabled } from "@/lib/getnet";

export const dynamic = "force-dynamic";

/** Devuelve el usuario logueado si es un cliente; si no, la respuesta de error. */
async function requireCustomer() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims(); // firma verificada sin viaje a Auth
  const user = data?.claims?.sub ? { id: data.claims.sub } : null;
  if (!user) return { error: NextResponse.json({ error: "No autenticado" }, { status: 401 }) };
  return { supabase, user };
}

/** Datos del cliente con sesión. El saldo y el estado de cada pedido salen del mismo cálculo que el panel. */
export async function GET() {
  const auth = await requireCustomer();
  if ("error" in auth) return auth.error;
  const { user } = auth;

  // La identidad sale de la sesión (cookie verificada por Supabase) y TODAS las consultas se filtran por ese id:
  // un cliente solo puede obtener sus propios datos, sin depender del estado de las políticas RLS.
  // (Las políticas RLS de la migración siguen siendo la defensa para el acceso directo desde el navegador.)
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return NextResponse.json({ error: "El servidor no está configurado." }, { status: 503 });
  }
  const db = createServiceRoleClient();

  const [profileRes, cuenta] = await Promise.all([
    db.from("profiles").select("full_name, phone, default_address, is_customer").eq("id", user.id).maybeSingle(),
    cuentaDelCliente(db, user.id).catch((e: Error) => {
      console.error("[cuenta]", e.message);
      return null;
    }),
  ]);

  if (profileRes.error) {
    console.error("[cuenta] profile", profileRes.error.message);
    return NextResponse.json({ error: "No pudimos leer tu perfil." }, { status: 500 });
  }
  if (!profileRes.data) return NextResponse.json({ error: "No se encontró tu perfil." }, { status: 404 });
  if (!profileRes.data.is_customer) return NextResponse.json({ error: "Esta sección es solo para clientes." }, { status: 403 });
  if (!cuenta) {
    return NextResponse.json({ error: "No pudimos leer tus pedidos y movimientos." }, { status: 500 });
  }

  return NextResponse.json({
    profile: {
      fullName: profileRes.data.full_name ?? "",
      phone: profileRes.data.phone ?? "",
      phoneFormatted: formatPhone(profileRes.data.phone),
      address: profileRes.data.default_address ?? "",
    },
    // El botón Pagar solo se habilita cuando Getnet tiene sus credenciales cargadas (o en modo demo fuera de producción).
    paymentsEnabled: getnetConfig().enabled || simulationEnabled(),
    ...cuenta,
  });
}

/** Edición de nombre, teléfono y dirección. Solo estos campos; nunca rol, saldo ni is_customer. */
export async function PATCH(request: Request) {
  const auth = await requireCustomer();
  if ("error" in auth) return auth.error;
  const { user } = auth;

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return NextResponse.json({ error: "El servidor no está configurado para guardar cambios." }, { status: 503 });
  }

  const body = await request.json().catch(() => ({}));
  const patch: Record<string, string> = {};

  if (body.fullName !== undefined) {
    const name = String(body.fullName).trim().slice(0, 120);
    if (!name) return NextResponse.json({ error: "El nombre no puede estar vacío." }, { status: 400 });
    patch.full_name = name;
  }
  if (body.address !== undefined) patch.default_address = String(body.address).trim().slice(0, 300);
  if (body.phone !== undefined) {
    const phone = normalizePhone(String(body.phone));
    if (!phone) return NextResponse.json({ error: PHONE_ERROR }, { status: 400 });
    patch.phone = phone;
  }
  if (Object.keys(patch).length === 0) return NextResponse.json({ error: "Nada para actualizar." }, { status: 400 });

  const service = createServiceRoleClient();
  if (patch.phone) {
    const { data: taken } = await service
      .from("profiles")
      .select("id")
      .eq("tel_norm", patch.phone)
      .neq("id", user.id)
      .limit(1)
      .maybeSingle();
    if (taken) return NextResponse.json({ error: "Ese teléfono ya pertenece a otra cuenta." }, { status: 409 });
  }

  const { error } = await service.from("profiles").update(patch).eq("id", user.id).eq("is_customer", true);
  if (error) {
    console.error("[cuenta] update", error.message);
    return NextResponse.json({ error: "No pudimos guardar los cambios." }, { status: error.code === "23505" ? 409 : 500 });
  }
  return NextResponse.json({ ok: true, phoneFormatted: patch.phone ? formatPhone(patch.phone) : undefined });
}
