import test from "node:test";
import assert from "node:assert/strict";
import { etiquetaComanda, etiquetaPedido, mesaVisible, numeroPedido } from "./etiqueta.ts";
import { esMesaDelSalon } from "../mesas.ts";

test("cada pedido se nombra siempre igual", () => {
  assert.equal(etiquetaPedido({ table_id: 7, delivery_type: "salon", origen: "web", customer_name: "Ana" }), "Mesa 7");
  assert.equal(etiquetaPedido({ delivery_type: "retiro", origen: "web", customer_name: "Ana" }), "Retiro · Ana");
  assert.equal(etiquetaPedido({ delivery_type: "delivery", origen: "web", customer_name: "Ana" }), "Delivery · Ana");
});

test("los ids internos nunca se muestran", () => {
  assert.equal(mesaVisible(5464571), null);
  assert.equal(etiquetaPedido({ table_id: 5464571, items: [{ id: "meta-customer", name: "Cliente: Beto" }] }), "Beto");
  assert.equal(etiquetaPedido({ table_id: 5464571 }), "Mostrador");
  // los pedidos copiados traen delivery_type "retiro" aunque sean de mesa
  assert.equal(etiquetaPedido({ table_id: 5, delivery_type: "retiro", order_type: "WEB", origen: "local", customer_name: "X" }), "Mesa 5");
  for (const o of [{ table_id: 5464571, customer_name: "Mesa 5464571" }, { table_id: 3333908, order_type: "DELIVERY" }]) {
    assert.doesNotMatch(etiquetaPedido(o), /\d{3,}/);
  }
  assert.equal(numeroPedido({ numero_dia: 23 }), "#23");
  assert.equal(numeroPedido({}), "");
});

test("las comandas de cocina usan el mismo nombre", () => {
  assert.equal(etiquetaComanda({ table_id: 0, orders: { delivery_type: "takeaway", origen: "web", customer_name: "Ana" } }), "Retiro · Ana");
  assert.equal(etiquetaComanda({ table_id: 5464571, mesa: { order_type: "DELIVERY", items: [{ id: "meta-customer", name: "Cliente: Beto" }] } }), "Delivery · Beto");
  assert.equal(etiquetaComanda({ table_id: 7, mesa: { order_type: "LOCAL" } }), "Mesa 7");
});

test("solo valen las mesas reales del salón", () => {
  for (const n of [1, 9, 20, 27, 30, 37, "7"]) assert.ok(esMesaDelSalon(n));
  for (const n of [0, 10, 12, 19, 28, 38, 40, 5464571, "", null]) assert.ok(!esMesaDelSalon(n));
});
