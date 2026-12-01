import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireDashboardAdmin } from "@/lib/dashboard/require-admin-api";

const METODOS = ["CASH", "MERCADO_PAGO", "SANTANDER_RIO", "BANK_TRANSFER", "CARD"];

/** Registrar un abono. `reference` la genera la pantalla: un doble toque no cobra dos veces. */
export async function POST(req: Request) {
  if (!(await requireDashboardAdmin())) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const clientId = String(body.clientId ?? "");
  const amount = Number(body.amount);
  const method = METODOS.includes(body.method) ? body.method : "CASH";
  const reference = String(body.reference ?? "").slice(0, 80);
  if (!clientId || !reference) return NextResponse.json({ error: "Faltan datos del pago." }, { status: 400 });
  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ error: "El importe tiene que ser mayor a cero." }, { status: 400 });
  }

  const db = await createClient();
  const { data, error } = await db.rpc("registrar_abono", {
    p_cliente: clientId,
    p_monto: amount,
    p_metodo: method,
    p_ref: `PANEL:${reference}`,
  });
  if (error) {
    console.error("[clientes/pay]", error.message);
    const conocido = error.code === "P0001";
    return NextResponse.json({ error: conocido ? error.message : "No se pudo registrar el pago." }, { status: conocido ? 400 : 500 });
  }
  return NextResponse.json({ ok: true, saldo: Number(data?.saldo) || 0, duplicado: Boolean(data?.duplicado) });
}
