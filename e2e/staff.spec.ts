import { expect, test, type Browser, type Page } from "@playwright/test";
import { entrarComoCliente, hacerPedido } from "./acciones";
import { hayDB, hayStaff, pedido, telefonoPrueba } from "./db";

/**
 * Dueño / staff. Necesita E2E_STAFF_TELEFONO y E2E_STAFF_CLAVE (los escribís vos en tu terminal; no quedan
 * guardados) y E2E_DB=1 para crear y borrar el cliente de prueba. Corre en compu y en celular.
 */
test.skip(() => !hayStaff(), "necesita E2E_STAFF_TELEFONO y E2E_STAFF_CLAVE");
test.describe.configure({ mode: "serial" });

async function entrarComoStaff(page: Page) {
  await page.goto("/acceso?redirect=/dashboard");
  await page.getByPlaceholder("Ej. 223 615 1152").fill(process.env.E2E_STAFF_TELEFONO!);
  await page.getByRole("button", { name: /CONTINUAR/ }).click();
  const clave = page.getByPlaceholder("Tu contraseña");
  await expect(clave).toHaveAttribute("type", "password");
  await expect(clave).toHaveAttribute("autocapitalize", "none");
  await clave.fill(process.env.E2E_STAFF_CLAVE!);
  // El ojito muestra lo escrito sin cambiarlo, y lo vuelve a ocultar.
  await page.getByRole("button", { name: "Mostrar contraseña" }).click();
  await expect(clave).toHaveAttribute("type", "text");
  await expect(clave).toHaveValue(process.env.E2E_STAFF_CLAVE!);
  await page.getByRole("button", { name: "Ocultar contraseña" }).click();
  await expect(clave).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: /ENTRAR/ }).click();
  await page.waitForURL(/\/dashboard/);
}

test("contraseña equivocada: dice 'Contraseña incorrecta'", async ({ page }) => {
  await page.goto("/acceso?redirect=/dashboard");
  await page.getByPlaceholder("Ej. 223 615 1152").fill(process.env.E2E_STAFF_TELEFONO!);
  await page.getByRole("button", { name: /CONTINUAR/ }).click();
  await page.getByPlaceholder("Tu contraseña").fill("esta-no-es-la-clave");
  await page.getByRole("button", { name: /ENTRAR/ }).click();
  await expect(page.getByText("Contraseña incorrecta.")).toBeVisible();
});

const PANTALLAS: Array<[string, RegExp | string]> = [
  ["/dashboard", "Buen día"], ["/dashboard/pedidos", "Pedidos web"], ["/dashboard/tables", /Abrir Mesa/],
  ["/dashboard/kitchen", "Panel de Cocina"], ["/dashboard/clientes", "CLIENTES"], ["/dashboard/orders", /Ventas|Hoy|Semana/],
  ["/dashboard/products", /Producto|Menú|Carta/], ["/dashboard/compras-y-stock", /COMPRAS|Stock/i], ["/dashboard/reports", "Reporte Diario"],
  ["/dashboard/reservations", /Reservas/], ["/dashboard/staff", /Personal|Equipo|Staff/i], ["/dashboard/settings", "Ajustes"],
  ["/dashboard/qr", /QR/], ["/dashboard/password", "Cambiar contraseña"],
];

test("todas las pantallas del panel abren rápido y sin errores", async ({ page }) => {
  await entrarComoStaff(page);
  const errores: string[] = [];
  page.on("pageerror", (e) => errores.push(`${page.url()}: ${e.message}`));
  for (const [ruta, texto] of PANTALLAS) {
    const t = Date.now();
    await page.goto(ruta);
    await expect(page.getByText(texto).first(), ruta).toBeVisible();
    expect(Date.now() - t, `${ruta} tarda`).toBeLessThan(8000);
  }
  await page.goto("/dashboard/password");
  await expect(page.getByRole("button", { name: "Mostrar contraseña" })).toHaveCount(3);
  expect(errores).toEqual([]);
});

test("Personal: teléfono y contraseña de cada empleado, con ojito (sin guardar)", async ({ page }) => {
  await entrarComoStaff(page);
  await page.goto("/dashboard/staff");
  await page.getByRole("button", { name: "Teléfono y contraseña" }).first().click();
  const dialogo = page.getByRole("dialog", { name: "Teléfono y contraseña" });
  await expect(dialogo.getByPlaceholder("223 615 1152")).toBeVisible();
  await expect(dialogo.getByRole("button", { name: "Mostrar contraseña" })).toBeVisible();
  await dialogo.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialogo).toHaveCount(0);
});

test("clientes: ficha, 'Ver como lo ve el cliente' y registrar pago visibles", async ({ page }) => {
  await entrarComoStaff(page);
  await page.goto("/dashboard/clientes");
  await page.locator("button", { hasText: /\$\d/ }).first().click();
  await expect(page.getByRole("button", { name: /Ver como lo ve el cliente/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Editar datos/ })).toBeVisible();
  await page.getByRole("button", { name: /Ver como lo ve el cliente/ }).click();
  await expect(page.getByText(/Mi cuenta corriente/)).toBeVisible();
});

/** Cliente en el celular y dueño en la compu a la vez: cada cambio del dueño le llega al cliente sin recargar. */
async function circuito(browser: Browser, forma: "retiro" | "delivery") {
  const cel = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const pc = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const cliente = await cel.newPage();
  const duenio = await pc.newPage();
  await entrarComoStaff(duenio);
  await duenio.goto("/dashboard/tables");
  await duenio.getByRole("button", { name: /activar el sonido/ }).click().catch(() => {});

  await entrarComoCliente(cliente, telefonoPrueba(forma === "retiro" ? 2 : 3));
  const id = await hacerPedido(cliente, forma);
  const cuenta = await cel.newPage();
  await cuenta.goto("/cuenta");
  await cuenta.evaluate(() => ((window as any).__sinRecargar = true));

  // Banda arriba, sin fondo oscuro: mientras está, se puede seguir usando el panel.
  const aviso = duenio.locator("[data-aviso]");
  await expect(aviso).toBeVisible({ timeout: 30_000 });
  const caja = (await aviso.boundingBox())!;
  expect(caja.width).toBeLessThanOrEqual(601);
  expect(caja.y).toBeLessThan(20);
  expect(Math.abs(caja.x + caja.width / 2 - (320 + 1440) / 2)).toBeLessThan(5); // centrada sobre el contenido
  await expect(duenio.locator("[data-aviso-fondo]")).toHaveCount(0);
  await duenio.keyboard.press("Escape");
  await expect(aviso).toBeVisible();
  await duenio.goto("/dashboard/reports");
  await expect(aviso).toBeVisible();
  await expect(duenio.locator(`[data-aviso="${id}"]`)).toBeVisible({ timeout: 60_000 });
  await expect(aviso).toContainText(forma === "retiro" ? "Retiro · " : "Delivery · ");
  await aviso.getByRole("button", { name: "Ver" }).click();
  await expect(duenio.locator("[data-aviso-detalle]")).toBeVisible();
  await aviso.getByRole("button", { name: "Aceptar" }).click();
  await expect(duenio.locator(`[data-aviso="${id}"]`)).toHaveCount(0);
  await expect(duenio).toHaveURL(new RegExp(`/dashboard/tables\\?pestana=${forma}`));
  await expect(duenio.locator(`[data-pestana="${forma}"]`)).toHaveAttribute("aria-selected", "true");
  await expect(cuenta.locator("[data-sonner-toast]", { hasText: "¡Bloom tomó tu pedido y ya lo estamos preparando!" }).first()).toBeVisible();

  // Tarjeta compacta: un solo botón; se despliega y se pliega. Sin "En preparación".
  await duenio.goto("/dashboard/pedidos");
  const tarjeta = duenio.locator(`[data-pedido="${id}"]`);
  await expect(tarjeta.getByRole("button", { name: "En preparación" })).toHaveCount(0);
  await tarjeta.locator("button").first().click();
  await expect(tarjeta).toHaveAttribute("data-activa", "true");
  const detalle = duenio.locator(`[data-detalle="${id}"]`);
  await expect(detalle.getByRole("button", { name: "Editar pedido" })).toBeVisible();
  await detalle.getByRole("button", { name: "Cerrar detalle" }).click();
  await expect(detalle).toHaveCount(0);
  const pasos = forma === "delivery"
    ? [["En camino", "Tu pedido va en camino"], ["Entregado", "¡Listo, que lo disfrutes!"]]
    : [["Listo", "Pronto te lo alcanzamos"], ["Entregado", "¡Listo, que lo disfrutes!"]];
  for (const [boton, mensaje] of pasos) {
    await tarjeta.getByRole("button", { name: boton, exact: true }).click();
    await expect(cuenta.locator("[data-sonner-toast]", { hasText: mensaje }).first()).toBeVisible();
  }
  // Cobrar al entregar
  await tarjeta.getByRole("button", { name: "Marcar cobrado" }).click();
  await duenio.locator(`[data-detalle="${id}"]`).getByRole("button", { name: "Efectivo" }).click();
  await expect(tarjeta).toHaveCount(0);
  if (hayDB()) {
    const p = pedido(id);
    expect([p.st, p.pagado, p.medio]).toEqual(["entregado", true, "CASH"]);
  }
  expect(await cuenta.evaluate(() => (window as any).__sinRecargar)).toBe(true);
  await cel.close();
  await pc.close();
}

test("circuito retiro: cliente en celular y dueño en compu", async ({ browser, isMobile }) => {
  test.skip(isMobile, "se corre una vez, con las dos pantallas");
  await circuito(browser, "retiro");
});

test("circuito delivery: cliente en celular y dueño en compu", async ({ browser, isMobile }) => {
  test.skip(isMobile, "se corre una vez, con las dos pantallas");
  await circuito(browser, "delivery");
});

test("POS: mesa 37 del cliente de prueba, 'Enviar a cocina' / 'Enviar pedido' sin error", async ({ page, isMobile }) => {
  test.skip(!hayDB(), "necesita E2E_DB=1");
  const cliente = await page.context().browser()!.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  const c = await cliente.newPage();
  await entrarComoCliente(c, telefonoPrueba(4));
  await hacerPedido(c, "mesa");
  await cliente.close();
  await entrarComoStaff(page);
  await page.goto("/dashboard/tables");
  await page.getByText(/Mesa 37/).first().click();
  const enviar = page.getByRole("button", { name: isMobile ? /^Enviar a cocina$/ : /^Enviar pedido$/ }).filter({ visible: true }).first();
  if (!isMobile) await page.locator("details summary", { hasText: /Notas y cobro/ }).first().click().catch(() => {});
  await enviar.click();
  await expect(page.getByText(/Enviado a cocina/)).toBeVisible();
});
