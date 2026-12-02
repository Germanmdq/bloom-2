import { expect, test } from "@playwright/test";
import { entrarComoCliente, hacerPedido } from "./acciones";
import { cambiarEstado, hayDB, NOMBRE_PRUEBA, pedido, telefonoPrueba } from "./db";

/**
 * Cliente en el celular: alta, pedidos de las tres formas, "Mi cuenta" en vivo, datos y salir.
 * Necesita E2E_DB=1 (crea un cliente de prueba y lo borra al final). Los cambios de estado los hace la base;
 * los mismos cambios hechos por el dueño desde la compu se prueban en staff.spec.ts.
 */
test.skip(({ isMobile }) => !isMobile, "el cliente usa el celular");
test.skip(() => !hayDB(), "necesita E2E_DB=1 para crear y borrar el cliente de prueba");
test.describe.configure({ mode: "serial" });

const TEL = telefonoPrueba(1);

test("alta de cliente nuevo: teléfono, nombre y listo", async ({ page }) => {
  await entrarComoCliente(page, TEL);
  await page.goto("/cuenta");
  await expect(page.getByText("Mi cuenta").first()).toBeVisible();
  await expect(page.getByText(NOMBRE_PRUEBA).first()).toBeVisible();
});

const avisos: Record<string, string> = {
  tomado: "¡Bloom tomó tu pedido!",
  en_preparacion: "Lo estamos preparando",
  listo: "Pronto te lo alcanzamos",
  en_camino: "Tu pedido va en camino",
  entregado: "¡Listo, que lo disfrutes!",
};

for (const forma of ["retiro", "delivery", "mesa"] as const) {
  test(`pedido ${forma}: precio de la base, en Mi cuenta al instante y cada estado en vivo`, async ({ page, context }) => {
    await entrarComoCliente(page, TEL);
    const id = await hacerPedido(page, forma, forma === "delivery" ? "Tarjeta" : "Efectivo");
    const p0 = pedido(id);
    expect(p0.st).toBe("recibido");
    expect(p0.medio).toBe(forma === "delivery" ? "CARD" : "CASH");
    expect(p0.pagado).toBe(false);
    expect(p0.ticket).toEqual(["PENDING"]);

    const cuenta = await context.newPage();
    await cuenta.goto("/cuenta");
    await expect(cuenta.locator(`[data-pedido="${id}"]`)).toBeVisible();
    await cuenta.evaluate(() => ((window as any).__sinRecargar = true));
    const pasos = forma === "delivery" ? ["tomado", "en_preparacion", "en_camino", "entregado"] : ["tomado", "en_preparacion", "listo", "entregado"];
    for (const e of pasos) {
      cambiarEstado(id, e);
      await expect(cuenta.locator("[data-sonner-toast]", { hasText: avisos[e] }).first()).toBeVisible();
    }
    await expect(cuenta.locator(`[data-pedido="${id}"]`, { hasText: "Entregado" })).toBeVisible();
    expect(await cuenta.evaluate(() => (window as any).__sinRecargar)).toBe(true);
    expect(pedido(id).pagado).toBe(false); // entregado y sin cobrar: lo cobra el staff con "Marcar cobrado"
  });
}

test("Mi cuenta: editar datos y salir; al volver entra sin contraseña", async ({ page }) => {
  await entrarComoCliente(page, TEL);
  await page.goto("/cuenta");
  await page.getByRole("button", { name: "Editar" }).click();
  await page.getByLabel(/Dirección/).fill("Calle de prueba 456");
  await page.getByRole("button", { name: /GUARDAR/i }).click();
  await page.waitForURL((u) => u.pathname === "/menu");
  await page.goto("/cuenta");
  await expect(page.getByText("Calle de prueba 456")).toBeVisible();
  await page.getByRole("button", { name: /Salir/ }).click();
  await page.waitForURL(/\/acceso/);
  await entrarComoCliente(page, TEL);
});
