import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";

export const dynamic = "force-dynamic";

/**
 * Último pedido del cliente con sesión, para "Repetir último pedido" en el inicio.
 * Sin sesión, sin pedidos o si no es cliente: { pedido: null } (el inicio muestra el video).
 * Los precios se toman después del catálogo vigente, nunca de acá.
 */
export async function GET() {
  const nada = NextResponse.json({ pedido: null }, { headers: { "Cache-Control": "no-store" } });
  const { data } = await (await createClient()).auth.getClaims();
  const id = data?.claims?.sub;
  if (!id || !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return nada;

  const db = createServiceRoleClient();
  const { data: perfil } = await db.from("profiles").select("is_customer").eq("id", id).maybeSingle();
  if (!perfil?.is_customer) return nada;

  const { data: o, error } = await db
    .from("orders")
    .select("id, items, created_at, delivery_type, table_id, es_comanda")
    .eq("customer_id", id)
    .eq("es_abono", false)
    .not("status", "in", "(cancelado,pending_payment)")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !o) return nada;

  const items = (Array.isArray(o.items) ? o.items : [])
    .filter((i: any) => i && !i.is_meta && i.id !== "meta-customer" && i.id !== "cc-payment" && i.name)
    .map((i: any) => ({ id: typeof i.id === "string" ? i.id : null, name: String(i.name), quantity: Math.max(1, Math.round(Number(i.quantity) || 1)) }));
  if (items.length === 0) return nada;

  const salon = o.es_comanda || o.delivery_type === "salon" || (o.table_id != null && o.delivery_type !== "delivery" && o.delivery_type !== "takeaway");
  return NextResponse.json({ pedido: { creado: o.created_at, salon, items } }, { headers: { "Cache-Control": "no-store" } });
}
