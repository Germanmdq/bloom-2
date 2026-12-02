"use client";

export type EstadoPush = "no-disponible" | "ios-instalar" | "preguntar" | "activo" | "bloqueado";

export function estadoPush(): EstadoPush {
  if (typeof window === "undefined" || !process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) return "no-disponible";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    return ios ? "ios-instalar" : "no-disponible";
  }
  if (Notification.permission === "denied") return "bloqueado";
  return Notification.permission === "granted" ? "activo" : "preguntar";
}

function clave(base64: string) {
  const b = atob((base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

/** Pide permiso (si hace falta) y suscribe este teléfono a los avisos de UN pedido. */
export async function activarPush(orderId: string): Promise<EstadoPush> {
  const antes = estadoPush();
  if (antes !== "preguntar" && antes !== "activo") return antes;
  if ((await Notification.requestPermission()) !== "granted") return estadoPush();

  const reg = await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
  await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: clave(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!),
    }));
  const res = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orderId, subscription: sub.toJSON() }),
  });
  if (!res.ok) throw new Error("No se pudo activar el aviso");
  return "activo";
}

/** Suscribe este navegador del personal a los avisos de pedidos nuevos (el permiso ya tiene que estar dado). */
export async function suscribirPushStaff() {
  if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || !("serviceWorker" in navigator) || !("PushManager" in window)) return false;
  if (Notification.permission !== "granted") return false;
  const reg = await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
  await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: clave(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) }));
  const res = await fetch("/api/push/staff", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ subscription: sub.toJSON() }),
  });
  return res.ok;
}
