import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { formatPhone, normalizePhone, PHONE_ERROR } from "@/lib/phone";
import { detalleCuenta } from "@/lib/cuenta-corriente";
import { esCancelado } from "@/lib/orders/estados";
import { getnetConfig, simulationEnabled } from "@/lib/getnet";

export const dynamic = "force-dynamic";

const METHOD_LABEL: Record<string, string> = {
  GETNET: "Getnet",
  MERCADO_PAGO: "Mercado Pago",
  CASH: "efectivo",
  SANTANDER_RIO: "Santander",
  CARD: "tarjeta",
  TRANSFER: "transferencia",
  BANK_TRANSFER: "transferencia",
  SIMULADO: "demo",
};

type PaymentStatus = "pagado" | "pendiente" | "parcial" | "cancelado";

/** Devuelve el usuario logueado si es un cliente; si no, la respuesta de error. */
async function requireCustomer() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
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

  const [profileRes, ordersRes, cuenta] = await Promise.all([
    db.from("profiles").select("full_name, phone, default_address, is_customer").eq("id", user.id).maybeSingle(),
    db
      .from("orders")
      .select("id, created_at, total, items, status, paid, es_cc, delivery_type, order_type")
      .eq("customer_id", user.id)
      .eq("es_abono", false)
      .neq("status", "pending_payment")
      .order("created_at", { ascending: false })
      .limit(100),
    detalleCuenta(db, user.id).catch((e: Error) => {
      console.error("[cuenta] cuenta corriente", e.message);
      return null;
    }),
  ]);

  if (profileRes.error) {
    console.error("[cuenta] profile", profileRes.error.message);
    return NextResponse.json({ error: "No pudimos leer tu perfil." }, { status: 500 });
  }
  if (!profileRes.data) return NextResponse.json({ error: "No se encontró tu perfil." }, { status: 404 });
  if (!profileRes.data.is_customer) return NextResponse.json({ error: "Esta sección es solo para clientes." }, { status: 403 });
  if (ordersRes.error || !cuenta) {
    console.error("[cuenta] consultas", ordersRes.error?.message);
    return NextResponse.json({ error: "No pudimos leer tus pedidos y movimientos." }, { status: 500 });
  }

  const enCuenta = new Map(cuenta.pedidos.map((p) => [p.id, p]));
  const orders = (ordersRes.data ?? []).map((o) => {
    const total = Number(o.total) || 0;
    const cc = enCuenta.get(o.id);
    const paidAmount = cc ? cc.pagado : o.paid ? total : 0;
    const paymentStatus: PaymentStatus = esCancelado(o.status)
      ? "cancelado"
      : cc
        ? cc.estado_pago === "impago" ? "pendiente" : cc.estado_pago
        : o.paid ? "pagado" : "pendiente";
    return {
      id: o.id as string,
      createdAt: o.created_at as string,
      total,
      paymentStatus,
      paidAmount,
      onAccount: Boolean(o.es_cc),
      channel: String(o.delivery_type ?? o.order_type ?? "").toLowerCase(),
      items: (Array.isArray(o.items) ? (o.items as any[]) : [])
        .filter((i) => i?.id !== "meta-customer" && !i?.is_meta)
        .map((i) => ({ name: String(i?.name ?? ""), quantity: Number(i?.quantity) || 1 })),
    };
  });

  const movements = [
    ...cuenta.pedidos.map((p) => ({ id: `o-${p.id}`, date: p.created_at, type: "cargo" as const, amount: p.total, detail: `Pedido #${p.id.slice(0, 6).toUpperCase()}` })),
    ...cuenta.abonos.map((a) => ({ id: `a-${a.id}`, date: a.created_at, type: "pago" as const, amount: a.total, detail: `Pago (${METHOD_LABEL[String(a.payment_method)] ?? a.payment_method ?? "efectivo"})` })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  return NextResponse.json({
    profile: {
      fullName: profileRes.data.full_name ?? "",
      phone: profileRes.data.phone ?? "",
      phoneFormatted: formatPhone(profileRes.data.phone),
      address: profileRes.data.default_address ?? "",
    },
    balance: cuenta.saldo,
    // El botón Pagar solo se habilita cuando Getnet tiene sus credenciales cargadas (o en modo demo fuera de producción).
    paymentsEnabled: getnetConfig().enabled || simulationEnabled(),
    orders,
    movements,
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
