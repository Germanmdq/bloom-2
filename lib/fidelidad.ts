/**
 * Café gratis: cada 10 cafés comprados, el siguiente es gratis y se descuenta solo (app y POS).
 *  - Se cuentan cafés, no pedidos. Arranca en 0 para todos el 4/12/2026 (lo de antes no cuenta).
 *  - Gratis va el café más barato del pedido. Queda en el pedido como una línea aparte con precio 0
 *    y `gratis: true`: así el total, la edición del pedido y el stock salen solos, y se sabe cuántos se usaron.
 *  - No cuentan: cancelados, pagos online sin terminar, abonos ni pedidos por QR de mesa (es_comanda):
 *    esos se cobran al cerrar la mesa en el POS, que crea la venta que sí cuenta.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

/** Desde cuándo se cuentan los cafés (hora de Argentina). */
export const INICIO_FIDELIDAD = "2026-12-04T00:00:00-03:00";
/** Cafés pagos para ganar uno gratis. */
export const CAFES_POR_GRATIS = 10;

const PALABRAS = ["café", "cafe", "capuccino", "capuchino", "cappuccino", "submarino", "chocolatada", "lágrima", "lagrima"];

/** Es café (o bebida de cafetería que suma: cortado, capuchino, submarino, chocolatada, lágrima). Té y mate no. */
export function esCafe(nombre: unknown): boolean {
  const n = String(nombre ?? "").toLowerCase();
  return PALABRAS.some((p) => n.includes(p));
}

export type ItemFidelidad = { id?: string; name?: string; price?: number | string; quantity?: number | string; gratis?: boolean; is_meta?: boolean };
export type PedidoFidelidad = { items?: unknown; status?: string | null; es_abono?: boolean | null; es_comanda?: boolean | null; created_at?: string | null };
export type EstadoFidelidad = { pagados: number; usados: number; disponibles: number; progreso: number; faltan: number };

const cantidad = (i: ItemFidelidad) => Math.max(0, Math.floor(Number(i.quantity) || 1));
const itemsDe = (p: PedidoFidelidad): ItemFidelidad[] => (Array.isArray(p.items) ? p.items : []);
const NO_CUENTAN = new Set(["cancelado", "cancelled", "pending_payment"]);

/** Pedido que suma al contador. */
export function cuentaParaFidelidad(p: PedidoFidelidad): boolean {
  if (NO_CUENTAN.has(String(p.status ?? "").toLowerCase())) return false;
  if (p.es_abono || p.es_comanda) return false;
  return !p.created_at || p.created_at >= new Date(INICIO_FIDELIDAD).toISOString();
}

/** Cafés pagos, gratis usados y gratis disponibles de un cliente, a partir de sus pedidos. */
export function estadoFidelidad(pedidos: PedidoFidelidad[]): EstadoFidelidad {
  let pagados = 0;
  let usados = 0;
  for (const p of pedidos) {
    if (!cuentaParaFidelidad(p)) continue;
    for (const i of itemsDe(p)) {
      if (i?.is_meta || !esCafe(i?.name)) continue;
      if (i.gratis) usados += cantidad(i);
      else pagados += cantidad(i);
    }
  }
  const disponibles = Math.max(0, Math.floor(pagados / CAFES_POR_GRATIS) - usados);
  const progreso = pagados % CAFES_POR_GRATIS;
  return { pagados, usados, disponibles, progreso, faltan: disponibles > 0 ? 0 : CAFES_POR_GRATIS - progreso };
}

/**
 * Aplica los cafés gratis que le tocan a este pedido. Café por café: si hay uno gratis disponible, va gratis;
 * si no, se paga y suma (al décimo, el siguiente ya es gratis, aunque esté en el mismo pedido).
 * Los gratis van a los cafés más baratos. Devuelve los ítems (los gratis, en una línea aparte) y cuánto se descontó.
 */
export function aplicarCafeGratis<T extends ItemFidelidad>(items: T[], estado: EstadoFidelidad): { items: T[]; gratis: number; ahorro: number } {
  const cafes = items.filter((i) => !i.is_meta && !i.gratis && esCafe(i.name) && Number(i.price) > 0);
  const unidades = cafes.reduce((s, i) => s + cantidad(i), 0);
  let disponibles = estado.disponibles;
  let pagados = estado.pagados;
  let gratis = 0;
  for (let n = 0; n < unidades; n++) {
    if (disponibles > 0) {
      disponibles--;
      gratis++;
    } else {
      pagados++;
      if (pagados % CAFES_POR_GRATIS === 0) disponibles++;
    }
  }
  if (gratis === 0) return { items, gratis: 0, ahorro: 0 };

  // Los más baratos primero (a igual precio, el que está antes en el pedido).
  const orden = cafes.map((i) => items.indexOf(i)).sort((a, b) => Number(items[a].price) - Number(items[b].price) || a - b);
  const sinCobrar = new Map<number, number>();
  let faltan = gratis;
  for (const idx of orden) {
    if (faltan === 0) break;
    const n = Math.min(faltan, cantidad(items[idx]));
    sinCobrar.set(idx, n);
    faltan -= n;
  }

  let ahorro = 0;
  const resultado: T[] = [];
  items.forEach((item, idx) => {
    const n = sinCobrar.get(idx) ?? 0;
    if (n === 0) return void resultado.push(item);
    ahorro += Number(item.price) * n;
    if (cantidad(item) > n) resultado.push({ ...item, quantity: cantidad(item) - n });
    resultado.push({ ...item, quantity: n, price: 0, gratis: true });
  });
  return { items: resultado, gratis, ahorro: Math.round(ahorro * 100) / 100 };
}

/** Columnas de `orders` que necesita estadoFidelidad. */
export const COLS_FIDELIDAD = "items, status, es_abono, es_comanda, created_at";

/** Estado del café gratis de un cliente, leído de sus pedidos desde el inicio. */
export async function fidelidadDeCliente(db: SupabaseClient, clienteId: string): Promise<EstadoFidelidad> {
  const { data, error } = await db
    .from("orders")
    .select(COLS_FIDELIDAD)
    .eq("customer_id", clienteId)
    .gte("created_at", new Date(INICIO_FIDELIDAD).toISOString());
  if (error) throw new Error(error.message);
  return estadoFidelidad((data ?? []) as PedidoFidelidad[]);
}
