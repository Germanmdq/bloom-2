import test from "node:test";
import assert from "node:assert/strict";
import { ajustarCarrito, categoriaEnModalidad, categoriasDe, nombrePublico, precioDe, productosDe } from "./modalidad.ts";

const cats = [
  { id: "cd", name: "Cafetería Delivery" }, { id: "c", name: "Cafetería" }, { id: "pd", name: "Platos Diarios" },
  { id: "b", name: "Bebidas" }, { id: "po", name: "Postres" }, { id: "e", name: "Empanadas" },
];
const prods = [
  { id: "1", name: "Té Delivery", price: 3500, category_id: "cd" }, { id: "2", name: "Café Pocillo", price: 3000, category_id: "c" },
  { id: "3", name: "Lentejas", price: 14500, category_id: "pd" }, { id: "4", name: "Agua", price: 3200, category_id: "b" },
  { id: "5", name: "Flan", price: 4500, category_id: "po" },
];

test("ninguna modalidad mezcla las dos cafeterías", () => {
  assert.deepEqual(productosDe("llevar", cats, prods).map((p) => p.id), ["1", "4"]);
  assert.deepEqual(productosDe("local", cats, prods).map((p) => p.id), ["2", "3"]);
  for (const m of ["local", "llevar"]) {
    assert.ok(!(categoriaEnModalidad("Cafetería", m) && categoriaEnModalidad("Cafetería Delivery", m)));
  }
  for (const n of ["platos", "platos diarios", "menú del día", "plato del día"]) assert.ok(!categoriaEnModalidad(n, "llevar"));
});

test("chips limpios y sin categorías vacías", () => {
  assert.deepEqual(categoriasDe("llevar", cats, prods).map((c) => nombrePublico(c.name)), ["Cafetería", "Bebidas"]);
  assert.equal(nombrePublico("Café Delivery Grande +1"), "Café Grande +1");
});

test("al cambiar de modalidad se recalcula y se saca lo que no corresponde", () => {
  const carrito = [{ id: "2", name: "Café Pocillo", price: 3000, quantity: 1 }, { id: "4", name: "Agua", price: 1, quantity: 2 }];
  const r = ajustarCarrito(carrito, productosDe("llevar", cats, prods));
  assert.deepEqual(r.queda, [{ id: "4", name: "Agua", price: 3200, quantity: 2 }]);
  assert.deepEqual(r.sale.map((i) => i.id), ["2"]);
});

test("el plato del día usa su precio propio", () => {
  const ajustes = { plato_del_dia_id: "3", plato_dia_price: 15900 };
  assert.equal(precioDe(prods[2], ajustes), 15900);
  assert.equal(precioDe(prods[1], ajustes), 3000);
});
