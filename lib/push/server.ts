import webpush from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mensajeCliente, type EstadoPedido } from "@/lib/orders/estados";
import { etiquetaPedido } from "@/lib/orders/etiqueta";
import { pestanaDe } from "@/lib/orders/pestana";

/** Solo servicios de push reales: el endpoint lo manda el navegador y no puede apuntar a cualquier lado. */
const HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.apple\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];

export function endpointValido(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== "string" || endpoint.length > 1000) return false;
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && !u.port && HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
}

function configurado() {
  const publica = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privada = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publica || !privada) return false;
  webpush.setVapidDetails(process.env.NEXT_PUBLIC_URL?.startsWith("https://") ? process.env.NEXT_PUBLIC_URL : "https://bloom-2-drab.vercel.app", publica, privada);
  return true;
}

/** Avisa el cambio de estado. Nunca hace fallar el cambio: la pantalla en vivo funciona igual sin push. */
export async function avisarEstado(svc: SupabaseClient, orderId: string, estado: EstadoPedido, delivery: boolean) {
  try {
    if (!configurado()) return;
    const { data } = await svc.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("order_id", orderId).limit(5);
    const payload = JSON.stringify({ title: "Bloom", body: mensajeCliente(estado, delivery), url: `/mi-pedido?id=${orderId}`, tag: orderId });
    await Promise.all(
      (data ?? []).filter((s) => endpointValido(s.endpoint)).map(async (s) => {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600, timeout: 5000 });
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) await svc.from("push_subscriptions").delete().eq("id", s.id);
          else console.error("[push]", code ?? "error");
        }
      }),
    );
  } catch (e) {
    console.error("[push]", e instanceof Error ? e.message : "error");
  }
}

/**
 * Avisa a los navegadores del personal que entró un pedido nuevo. Queda en pantalla hasta tocarlo (requireInteraction)
 * y al tocarlo trae al frente Bloom en la pestaña del pedido. Nunca hace fallar el pedido.
 */
export async function avisarStaffPedidoNuevo(svc: SupabaseClient, orderId: string) {
  try {
    if (!configurado()) return;
    const [{ data: o }, { data: subs }] = await Promise.all([
      svc.from("orders").select("id, numero_dia, total, customer_name, delivery_type, table_id, origen, items").eq("id", orderId).maybeSingle(),
      svc.from("push_staff").select("id, endpoint, p256dh, auth").limit(50),
    ]);
    if (!o || !subs?.length) return;
    const total = `$${Number(o.total || 0).toLocaleString("es-AR")}`;
    const payload = JSON.stringify({
      title: `🔔 Pedido nuevo${o.numero_dia ? ` #${o.numero_dia}` : ""}`,
      body: `${etiquetaPedido(o)} · ${total}`,
      url: `/dashboard/tables?pestana=${pestanaDe(o)}`,
      tag: `nuevo-${o.id}`,
      requireInteraction: true,
    });
    await Promise.all(
      subs.filter((s) => endpointValido(s.endpoint)).map(async (s) => {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 1800, timeout: 5000, urgency: "high" });
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          // Suscripción vencida (el navegador la dio de baja): se saca de la lista.
          if (code === 404 || code === 410) await svc.from("push_staff").delete().eq("id", s.id);
          else console.error("[push staff]", code ?? "error");
        }
      }),
    );
  } catch (e) {
    console.error("[push staff]", e instanceof Error ? e.message : "error");
  }
}
