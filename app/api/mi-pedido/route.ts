import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { esDelivery, normalizarEstado } from "@/lib/orders/estados";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLS = "id, status, total, items, delivery_type, created_at, estados_hora, origen, customer_id";
const ACTIVOS = ["recibido", "tomado", "en_preparacion", "listo", "en_camino"];

/**
 * ?id=UUID → ese pedido. Sin id → el pedido activo del cliente con sesión.
 * Un pedido de una cuenta solo lo ve su dueño. El de un invitado se abre con su id (imposible de adivinar)
 * y nunca devuelve teléfono, nombre ni dirección.
 */
export async function GET(req: Request) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return NextResponse.json({ error: "El servidor no está configurado." }, { status: 503 });
  }
  const id = new URL(req.url).searchParams.get("id");
  if (id && !UUID.test(id)) return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });

  const session = await createClient();
  const { data: sesion } = await session.auth.getClaims(); // firma verificada sin viaje a Auth
  const userId = sesion?.claims?.sub ?? null;
  if (!id && !userId) return NextResponse.json({ pedido: null });

  const svc = createServiceRoleClient();
  const query = svc.from("orders").select(COLS).eq("origen", "web").neq("status", "pending_payment");
  const { data, error } = id
    ? await query.eq("id", id).maybeSingle()
    : await query
        .eq("customer_id", userId!)
        .in("status", ACTIVOS)
        .gte("created_at", new Date(Date.now() - 24 * 3600_000).toISOString())
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
  if (error) {
    console.error("[mi-pedido]", error.message);
    return NextResponse.json({ error: "No pudimos leer tu pedido." }, { status: 500 });
  }
  if (!data || (data.customer_id && data.customer_id !== userId)) return NextResponse.json({ pedido: null });

  return NextResponse.json({
    pedido: {
      id: data.id,
      estado: normalizarEstado(data.status),
      delivery: esDelivery(data),
      total: Number(data.total) || 0,
      creado: data.created_at,
      horas: data.estados_hora ?? {},
      items: (Array.isArray(data.items) ? data.items : []).map((i: any) => ({
        name: String(i?.name ?? ""),
        quantity: Number(i?.quantity) || 1,
      })),
      // Con cuenta, la pantalla usa Realtime; un invitado consulta cada pocos segundos.
      enVivo: Boolean(data.customer_id),
    },
  });
}
