import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireDashboardAdmin } from "@/lib/dashboard/require-admin-api";

export const dynamic = "force-dynamic";

const COFFEE_WORDS = ["café", "cafe", "capuccino", "submarino", "chocolatada", "lágrima", "lagrima"];
const coffeeCount = (items: any[]) =>
  items.reduce((acc, item) => {
    const n = String(item?.name ?? "").toLowerCase();
    return COFFEE_WORDS.some((w) => n.includes(w)) ? acc + (Number(item?.quantity) || 0) : acc;
  }, 0);

/**
 * Cobro a cuenta corriente desde el panel. La venta se guarda en una sola operación de la base y el
 * saldo lo suma el trigger. Un pedido web se cobra sobre el mismo pedido: no se crea otra venta.
 * El panel solo se cierra si esto responde ok.
 */
export async function POST(req: Request) {
  if (!(await requireDashboardAdmin())) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const body: any = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });

  const tableId = Number(body.tableId);
  const customerId = String(body.customerId ?? "").trim();
  const total = Number(body.total);
  const discount = Number(body.discount) || 0;
  const items = Array.isArray(body.items) ? body.items : [];
  const waiterId = body.waiterId ? String(body.waiterId) : null;
  const deliveryPersonId = parseInt(String(body.deliveryPersonId ?? ""), 10) || null;
  const webOrderId = body.webOrderId ? String(body.webOrderId) : null;

  if (!customerId) return NextResponse.json({ error: "Elegí un cliente de la lista para cargar la cuenta corriente." }, { status: 400 });
  if (!Number.isFinite(total) || total <= 0) return NextResponse.json({ error: "El total tiene que ser mayor a cero." }, { status: 400 });
  if (!Number.isFinite(tableId)) return NextResponse.json({ error: "Falta la mesa." }, { status: 400 });

  const db = await createClient();
  const { data: customer } = await db.from("profiles").select("id, full_name, coffee_stamps").eq("id", customerId).maybeSingle();
  if (!customer) return NextResponse.json({ error: "El cliente elegido no existe." }, { status: 404 });

  const { data: rpc, error } = webOrderId
    ? await db.rpc("cobrar_pedido_web", {
        p_id: webOrderId,
        p_total: total,
        p_payment_method: "CUENTA_CORRIENTE",
        p_items: items,
        p_discount: discount,
        p_customer_id: customerId,
        p_cuenta_corriente: true,
        p_waiter_id: waiterId,
        p_delivery_person_id: deliveryPersonId,
      })
    : await db.rpc("close_table_and_create_order", {
        p_table_id: tableId,
        p_total: total,
        p_payment_method: "CUENTA_CORRIENTE",
        p_status: "entregado",
        p_paid: false,
        p_waiter_id: waiterId,
        p_customer_id: customerId,
        p_customer_name: customer.full_name || null,
        p_discount: discount,
        p_items: items,
        p_delivery_person_id: deliveryPersonId,
        p_cuenta_corriente: true,
      });
  if (error || !rpc?.order_id) {
    console.error("[cuenta-corriente]", error?.message);
    return NextResponse.json(
      { error: error?.code === "P0001" ? error.message : "No se pudo registrar la venta. La mesa sigue abierta." },
      { status: 500 },
    );
  }
  if (webOrderId) await db.from("salon_tables").update({ status: "FREE", total: 0, items: [] }).eq("id", tableId);

  // Sellos de café: si falla no afecta la venta ni el saldo.
  const cafes = coffeeCount(items);
  if (cafes > 0) {
    const stamps = (Number(customer.coffee_stamps) || 0) + cafes;
    const { error: e } = await db.from("profiles").update({ coffee_stamps: stamps % 10 }).eq("id", customerId);
    if (e) console.error("[cuenta-corriente] sellos", e.message);
  }

  return NextResponse.json({ ok: true, orderId: rpc.order_id, customerName: customer.full_name });
}
