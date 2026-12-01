import test from "node:test";
import assert from "node:assert/strict";
import { esActivo, esCancelado, mensajeCliente, normalizarEstado, pasosPedido, siguientePaso } from "./estados.ts";

test("los estados viejos se siguen entendiendo", () => {
  assert.equal(normalizarEstado("pending"), "recibido");
  assert.equal(normalizarEstado("completed"), "entregado");
  assert.equal(normalizarEstado("paid"), "entregado");
  assert.ok(esCancelado("cancelled"));
  assert.ok(!esActivo("pending_payment"));
  assert.ok(!esActivo("entregado"));
});

test("retiro y delivery recorren todos sus pasos", () => {
  for (const delivery of [false, true]) {
    const vistos = ["recibido"];
    for (let p = siguientePaso("recibido", delivery); p; p = siguientePaso(p.estado, delivery)) vistos.push(p.estado);
    assert.deepEqual(vistos, pasosPedido(delivery));
  }
  assert.equal(siguientePaso("cancelado", false), null);
  assert.equal(mensajeCliente("listo", false), "Pronto te lo alcanzamos");
  assert.equal(mensajeCliente("en_camino", true), "Tu pedido va en camino");
});
