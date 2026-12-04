import { NextResponse } from "next/server";
import { requireDashboardAdmin } from "@/lib/dashboard/require-admin-api";
import { createClient } from "@/lib/supabase/server";

const MEDIOS = ["CASH", "CARD", "BANK_TRANSFER", "MERCADO_PAGO", "SANTANDER_RIO", "GETNET"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Linea = { id: string; quantity: number; notes?: string; gratis?: boolean };
/** Un café gratis (precio 0) es una línea aparte de las unidades pagas del mismo producto. */
const clave = (i: { id?: unknown; gratis?: unknown }) => `${String(i.id)}${i.gratis ? ":gratis" : ""}`;

/**
 * Edita un pedido (ítems, nota, medio de pago y dirección). Nombre y precio de los productos nuevos salen de la base;
 * los que ya estaban conservan el precio con que se pidieron. Total, stock, saldo e historial los resuelve `editar_pedido`.
 */
export async function POST(req: Request) {
  if (!(await requireDashboardAdmin())) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { orderId?: string; items?: Linea[]; nota?: string; medio?: string; direccion?: string };
  const { orderId, items } = body;
  if (typeof orderId !== "string" || !Array.isArray(items) || items.length === 0) {
    return NextResponse.json({ error: "El pedido tiene que tener al menos un producto." }, { status: 400 });
  }
  if (items.some((i) => typeof i?.id !== "string" || !(Number(i.quantity) > 0) || Number(i.quantity) > 999)) {
    return NextResponse.json({ error: "Cantidad inválida." }, { status: 400 });
  }
  if (body.medio != null && !MEDIOS.includes(body.medio)) return NextResponse.json({ error: "Medio de pago inválido." }, { status: 400 });

  const db = await createClient();
  const { data: o, error: e1 } = await db.from("orders").select("items, status").eq("id", orderId).maybeSingle();
  if (e1 || !o) return NextResponse.json({ error: "El pedido no existe." }, { status: 404 });
  if (o.status === "cancelado") return NextResponse.json({ error: "No se puede editar un pedido cancelado." }, { status: 409 });

  const previos = (Array.isArray(o.items) ? o.items : []) as any[];
  const meta = previos.filter((i) => i?.is_meta || i?.id === "meta-customer");
  const porClave = new Map(previos.filter((i) => !(i?.is_meta || i?.id === "meta-customer")).map((i) => [clave(i), i]));
  // Un gratis solo se conserva si ya estaba: no se puede crear uno nuevo desde el editor.
  const nuevosIds = [...new Set(items.filter((i) => !porClave.has(clave(i))).map((i) => i.id))];
  if (nuevosIds.some((id) => !UUID.test(id))) return NextResponse.json({ error: "Producto inválido." }, { status: 400 });

  const productos = new Map<string, { name: string; price: number }>();
  if (nuevosIds.length) {
    const { data, error } = await db.from("products").select("id, name, price").in("id", nuevosIds);
    if (error) return NextResponse.json({ error: "No se pudieron leer los productos." }, { status: 500 });
    for (const p of data ?? []) productos.set(p.id, { name: p.name, price: Number(p.price) || 0 });
    if (productos.size !== nuevosIds.length) return NextResponse.json({ error: "Un producto ya no existe." }, { status: 400 });
  }

  const lineas = items.map((i) => {
    const viejo = porClave.get(clave(i));
    const base = viejo ? { ...viejo } : { id: i.id, ...productos.get(i.id)! };
    const nota = typeof i.notes === "string" ? i.notes.trim().slice(0, 200) : undefined;
    return { ...base, quantity: Math.round(Number(i.quantity)), ...(nota !== undefined ? { notes: nota || undefined } : {}) };
  });

  const texto = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : null);
  const { data, error } = await db.rpc("editar_pedido", {
    p_id: orderId,
    p_items: [...lineas, ...meta],
    p_nota: texto(body.nota, 500),
    p_medio: body.medio ?? null,
    p_direccion: texto(body.direccion, 300),
  });
  if (error) {
    const conocido = error.code === "P0001";
    if (!conocido) console.error("[orders/editar]", error.message);
    return NextResponse.json({ error: conocido ? error.message : "No se pudo guardar el pedido." }, { status: conocido ? 409 : 500 });
  }
  return NextResponse.json({ ok: true, ...data });
}
