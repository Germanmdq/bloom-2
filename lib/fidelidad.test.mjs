import test from "node:test";
import assert from "node:assert/strict";
import { aplicarCafeGratis, esCafe, estadoFidelidad } from "./fidelidad.ts";

const hoy = "2026-12-05T12:00:00.000Z";
const pedido = (items, extra = {}) => ({ items, status: "entregado", created_at: hoy, ...extra });
const cafe = (quantity, price = 3000, extra = {}) => ({ id: "c1", name: "Café Pocillo", price, quantity, ...extra });

test("qué cuenta como café", () => {
  for (const n of ["Café Pocillo", "Café Delivery Grande +1", "Capuccino", "Capuchino Delivery", "Submarino", "Chocolatada", "Café c/ Leche - Lágrima Doble"]) assert.ok(esCafe(n), n);
  for (const n of ["Té Delivery", "Mate Cocido Delivery", "Medialuna", "Té / Saborizado / Mate Cocido"]) assert.ok(!esCafe(n), n);
});

test("cuenta cafés pagos y gratis usados; no cuenta cancelados, abonos, QR de mesa ni lo anterior al inicio", () => {
  const e = estadoFidelidad([
    pedido([cafe(4), { id: "m", name: "Medialuna", price: 1500, quantity: 3 }]),
    pedido([cafe(6)]),
    pedido([cafe(1, 0, { gratis: true })]),
    pedido([cafe(5)], { status: "cancelado" }),
    pedido([cafe(5)], { status: "pending_payment" }),
    pedido([cafe(5)], { es_abono: true }),
    pedido([cafe(5)], { es_comanda: true }),
    pedido([cafe(50)], { created_at: "2026-11-30T12:00:00.000Z" }),
  ]);
  assert.deepEqual(e, { pagados: 10, usados: 1, disponibles: 0, progreso: 0, faltan: 10 });
});

test("con 10 cafés pagos hay 1 gratis disponible", () => {
  const e = estadoFidelidad([pedido([cafe(10)])]);
  assert.equal(e.disponibles, 1);
  assert.equal(e.faltan, 0);
});

test("el gratis va al café más barato y queda en una línea aparte con precio 0", () => {
  const items = [
    { id: "cap", name: "Capuccino", price: 7300, quantity: 1 },
    { id: "poc", name: "Café Pocillo", price: 3000, quantity: 2 },
    { id: "med", name: "Medialuna", price: 1500, quantity: 1 },
  ];
  const r = aplicarCafeGratis(items, { pagados: 10, usados: 0, disponibles: 1, progreso: 0, faltan: 0 });
  assert.equal(r.gratis, 1);
  assert.equal(r.ahorro, 3000);
  assert.deepEqual(r.items, [
    { id: "cap", name: "Capuccino", price: 7300, quantity: 1 },
    { id: "poc", name: "Café Pocillo", price: 3000, quantity: 1 },
    { id: "poc", name: "Café Pocillo", price: 0, quantity: 1, gratis: true },
    { id: "med", name: "Medialuna", price: 1500, quantity: 1 },
  ]);
});

test("sin gratis disponible no cambia nada", () => {
  const items = [cafe(3)];
  const r = aplicarCafeGratis(items, { pagados: 4, usados: 0, disponibles: 0, progreso: 4, faltan: 6 });
  assert.equal(r.gratis, 0);
  assert.equal(r.items, items);
});

test("el décimo se paga y el undécimo sale gratis en el mismo pedido", () => {
  const r = aplicarCafeGratis([cafe(2)], { pagados: 9, usados: 0, disponibles: 0, progreso: 9, faltan: 1 });
  assert.equal(r.gratis, 1);
  assert.deepEqual(r.items, [cafe(1), cafe(1, 0, { gratis: true })]);
});

test("un pedido sin café no usa el gratis disponible", () => {
  const items = [{ id: "m", name: "Medialuna", price: 1500, quantity: 2 }];
  const r = aplicarCafeGratis(items, { pagados: 10, usados: 0, disponibles: 1, progreso: 0, faltan: 0 });
  assert.equal(r.gratis, 0);
});

test("un café que ya viene gratis no se vuelve a descontar", () => {
  const items = [cafe(1, 0, { gratis: true })];
  const r = aplicarCafeGratis(items, { pagados: 10, usados: 0, disponibles: 1, progreso: 0, faltan: 0 });
  assert.equal(r.gratis, 0);
});
