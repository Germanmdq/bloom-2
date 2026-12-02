import { expect, type Page } from "@playwright/test";
import { NOMBRE_PRUEBA } from "./db";

/** Pasos que comparten las pruebas del cliente y del staff. */
export async function entrarComoCliente(page: Page, tel: string, nombre = NOMBRE_PRUEBA) {
  await page.goto("/acceso?redirect=/menu");
  await page.getByPlaceholder("Ej. 223 615 1152").fill(tel);
  await page.getByRole("button", { name: /CONTINUAR/ }).click();
  const alta = page.getByPlaceholder("¿Cómo te llamás?");
  await Promise.race([alta.waitFor(), page.waitForURL((u) => u.pathname === "/menu")]);
  if (await alta.isVisible().catch(() => false)) {
    await alta.fill(nombre);
    await page.getByRole("button", { name: /CREAR CUENTA/ }).click();
  }
  await page.waitForURL((u) => u.pathname === "/menu");
}

/** Para llevar es solo delivery. Medios: "Efectivo" o "Cuenta corriente" (este, con sesión de cliente). */
export async function hacerPedido(page: Page, forma: "delivery" | "mesa", medio: "Efectivo" | "Cuenta corriente" = "Efectivo") {
  await page.goto("/menu");
  await page.getByRole("button", { name: forma === "mesa" ? /SALÓN/ : /TAKE AWAY/ }).click();
  await page.locator(".filter-chip", { hasText: /^Cafetería$/ }).click();
  await page.locator(".product-card").first().click();
  await page.getByText(/Agregar al pedido/).click();
  await page.getByRole("button", { name: /Abrir carrito|Ver mi pedido/ }).first().click();
  if (forma === "mesa") await page.getByLabel("Número de mesa").selectOption("37");
  if (forma === "delivery") {
    const dir = page.getByPlaceholder(/Calle/).first();
    if (await dir.isVisible().catch(() => false)) await dir.fill("Calle de prueba 123");
  }
  await page.getByRole("button", { name: new RegExp(`^${medio}`) }).click();
  // La respuesta se lee al pasar: después la página se va a "Mi pedido" y ya no se puede leer.
  let listo!: (v: { ok: boolean; cuerpo: any }) => void;
  const respuesta = new Promise<{ ok: boolean; cuerpo: any }>((r) => (listo = r));
  await page.route("**/api/orders", async (ruta) => {
    const r = await ruta.fetch();
    const texto = await r.text();
    await ruta.fulfill({ response: r, body: texto });
    listo({ ok: r.ok(), cuerpo: JSON.parse(texto || "{}") });
  }, { times: 1 });
  await page.getByRole("button", { name: /Confirmar Pedido/ }).click();
  const { ok, cuerpo } = await respuesta;
  expect(ok, JSON.stringify(cuerpo)).toBe(true);
  expect(cuerpo.orderId).toBeTruthy();
  return cuerpo.orderId as string;
}
