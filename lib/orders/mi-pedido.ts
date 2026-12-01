"use client";

/** Último pedido enviado desde este teléfono (comodidad: si se borra, con cuenta igual se encuentra). */
const CLAVE = "bloom_mi_pedido";

/** Evento: se acaba de enviar un pedido desde esta pantalla. */
export const PEDIDO_ENVIADO = "bloom:pedido-enviado";

export function recordarPedido(id: string) {
  try { localStorage.setItem(CLAVE, JSON.stringify({ id, t: Date.now() })); } catch {}
}

export function pedidoRecordado(): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE) ?? "null");
    return v?.id && Date.now() - v.t < 24 * 3600_000 ? String(v.id) : null;
  } catch {
    return null;
  }
}

export function olvidarPedido() {
  try { localStorage.removeItem(CLAVE); } catch {}
}
