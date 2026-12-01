/** Mesas reales del salón. Única lista: la usan los QR, el carrito y el servidor. */
export const SECTORES = [
  { nombre: "Abajo", mesas: [1, 2, 3, 4, 5, 6, 7, 8, 9] },
  { nombre: "Deck", mesas: [20, 21, 22, 23, 24, 25, 26, 27] },
  { nombre: "Arriba", mesas: [30, 31, 32, 33, 34, 35, 36, 37] },
] as const;

const MESAS = new Set<number>(SECTORES.flatMap((s) => [...s.mesas]));

export const esMesaDelSalon = (n: unknown) => MESAS.has(Number(n));
