/**
 * Qué se ofrece en cada modalidad. Único lugar: lo usan la carta, el carrito y el servidor (/api/orders).
 *  - El café tiene dos versiones: "Cafetería Delivery" (para llevar) reemplaza a "Cafetería" (salón).
 *  - El resto tiene un solo precio. Una categoría que no está acá NO se muestra: hay que definirla
 *    (dudas en ~/Documents/bloom-2-revisar/productos-modalidad.md).
 * Para que una categoría aparezca en las dos, se la agrega a las dos listas. Nunca agregar las dos cafeterías a la misma.
 */
export type Modalidad = "local" | "llevar";
export type Entrega = "mesa" | "delivery"; // para llevar es solo delivery

export const MODALIDAD_LABEL: Record<Modalidad, string> = { local: "Salón", llevar: "Para llevar" };

const CATEGORIAS: Record<Modalidad, string[]> = {
  llevar: ["cafetería delivery", "pastelería", "panificados", "sandwiches", "empanadas", "jugos y licuados", "bebidas"],
  local: [
    "cafetería", "desayunos y meriendas", "platos diarios", "promociones", "ensaladas",
    "hamburguesas", "milanesas", "pastas", "pizzas", "tartas individuales",
  ],
};

const clave = (s: unknown) => String(s ?? "").trim().toLowerCase();

type Cat = { id: string; name?: string | null };
type Prod = { id: string; category_id?: string | null };

export const categoriaEnModalidad = (nombre: unknown, m: Modalidad) => CATEGORIAS[m].includes(clave(nombre));

/** "Cafetería Delivery" → "Cafetería"; "Café Delivery Grande" → "Café Grande". Solo para mostrar. */
export const nombrePublico = (nombre: unknown) =>
  String(nombre ?? "").replace(/\s*\bdelivery\b/i, "").replace(/\s{2,}/g, " ").trim();

/** Categorías de la modalidad, en orden y solo si tienen productos. */
export function categoriasDe<C extends Cat>(m: Modalidad, categorias: C[], productos: Prod[]): C[] {
  const conProductos = new Set(productos.map((p) => p.category_id));
  return CATEGORIAS[m]
    .map((n) => categorias.find((c) => clave(c.name) === n))
    .filter((c): c is C => Boolean(c && conProductos.has(c.id)));
}

export function productosDe<P extends Prod>(m: Modalidad, categorias: Cat[], productos: P[]): P[] {
  const ids = new Set(categoriasDe(m, categorias, productos).map((c) => c.id));
  return productos.filter((p) => p.category_id && ids.has(p.category_id));
}

/** El plato del día tiene precio propio (Ajustes). */
export function precioDe(
  p: { id: string; price: unknown },
  ajustes?: { plato_del_dia_id?: string | null; plato_dia_price?: unknown } | null,
): number {
  const dia = Number(ajustes?.plato_dia_price) || 0;
  return ajustes?.plato_del_dia_id === p.id && dia > 0 ? dia : Number(p.price) || 0;
}

/** Al cambiar de modalidad: lo que sigue disponible queda con su precio vigente; el resto se saca. */
export function ajustarCarrito<I extends { id: string; price: number; name: string }>(
  carrito: I[],
  disponibles: Array<{ id: string; price: unknown }>,
  ajustes?: Parameters<typeof precioDe>[1],
): { queda: I[]; sale: I[] } {
  const porId = new Map(disponibles.map((p) => [p.id, p]));
  const queda: I[] = [];
  const sale: I[] = [];
  for (const item of carrito) {
    const p = porId.get(item.id);
    if (p) queda.push({ ...item, price: precioDe(p, ajustes) });
    else sale.push(item);
  }
  return { queda, sale };
}
