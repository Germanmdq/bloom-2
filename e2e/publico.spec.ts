import { expect, test, type Page } from "@playwright/test";

/** Lo que ve cualquiera, sin cuenta. Corre en celular y en compu. No escribe nada en la base. */

const errores = (page: Page) => {
  const lista: string[] = [];
  page.on("pageerror", (e) => lista.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource|favicon|ERR_|net::/i.test(m.text())) lista.push(m.text());
  });
  return lista;
};

test("portada: dos botones, video aparte y plato del día, rápido y sin errores", async ({ page }) => {
  const e = errores(page);
  const t = Date.now();
  await page.goto("/menu");
  await expect(page.getByRole("button", { name: /TAKE AWAY/ })).toBeVisible();
  expect(Date.now() - t, "tarda en abrir").toBeLessThan(6000);
  await expect(page.getByRole("button", { name: /SALÓN/ })).toBeVisible();
  await expect(page.locator(".home-feature-video video")).toHaveCount(1);
  await expect(page.getByText("Ver Menú Completo")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  expect(e).toEqual([]);
});

for (const [modo, boton, otra] of [["Para llevar", /TAKE AWAY/, "Desayunos y Meriendas"], ["Salón", /SALÓN/, "Panificados"]] as const) {
  test(`carta ${modo}: categorías limpias, sin repetidos y con precio`, async ({ page }) => {
    await page.goto("/menu");
    await page.getByRole("button", { name: boton }).click();
    await expect(page.locator(".product-card").first()).toBeVisible();
    const chips = await page.locator(".filter-chip").allInnerTexts();
    expect(chips.some((c) => /delivery/i.test(c))).toBe(false);
    expect(chips.filter((c) => /^Cafeter/.test(c))).toHaveLength(1);
    expect(chips).not.toContain(otra);
    const nombres = await page.locator(".product-card h3").allInnerTexts();
    expect(new Set(nombres).size).toBe(nombres.length);
    for (const precio of await page.locator(".product-card .product-price").allInnerTexts()) expect(precio).toMatch(/^\$\s?\d{1,3}(\.\d{3})*$/);
  });
}

test("carrito para llevar: solo delivery, sin mesa; pago online, efectivo y cuenta corriente en ese orden", async ({ page }) => {
  await page.goto("/menu");
  await page.getByRole("button", { name: /TAKE AWAY/ }).click();
  await page.locator(".product-card").first().click();
  await page.getByText(/Agregar al pedido/).click();
  await page.getByRole("button", { name: /Abrir carrito|Ver mi pedido/ }).first().click();
  await expect(page.getByText(/Retiro|retirar/)).toHaveCount(0);
  await expect(page.getByText(/Delivery: te lo llevamos/)).toBeVisible();
  await expect(page.getByLabel("Número de mesa")).toHaveCount(0);
  const medios = await page.locator("button[aria-pressed]").filter({ hasText: /^(Pago online|Pago simulado|Efectivo|Cuenta corriente)/ }).allInnerTexts();
  expect(medios.map((t) => t.split("\n")[0])).toEqual([expect.stringMatching(/^Pago (online|simulado)/), "Efectivo", "Cuenta corriente"]);
  await expect(page.getByRole("button", { name: /^Tarjeta/ })).toHaveCount(0);
});

test("salón: mesa entre las 25 reales; el QR fija la mesa y uno inventado no", async ({ page }) => {
  await page.goto("/menu");
  await page.getByRole("button", { name: /SALÓN/ }).click();
  await page.locator(".product-card").first().click();
  await page.getByText(/Agregar al pedido/).click();
  await page.getByRole("button", { name: /Abrir carrito|Ver mi pedido/ }).first().click();
  const mesas = (await page.getByLabel("Número de mesa").locator("option").allInnerTexts()).filter((t) => /^Mesa/.test(t));
  expect(mesas).toHaveLength(25);
  await page.goto("/menu?table=7&zona=mesa&num=7&sector=Abajo");
  await expect(page.getByText("Mesa 7 · Abajo").first()).toBeVisible();
  await page.goto("/menu?table=12");
  await expect(page.getByText(/Mesa 12/)).toHaveCount(0);
});

test("reservas y acceso abren; el teléfono no se autocorrige", async ({ page }) => {
  await page.goto("/reservations");
  await expect(page.getByRole("heading").first()).toBeVisible();
  await page.goto("/acceso");
  const tel = page.getByPlaceholder("Ej. 223 615 1152");
  await expect(tel).toBeVisible();
  await expect(tel).toHaveAttribute("autocapitalize", "none");
  await expect(tel).toHaveAttribute("autocorrect", "off");
  // Ningún aviso tapa el botón de entrar.
  const boton = page.getByRole("button", { name: /CONTINUAR/ });
  const libre = await boton.evaluate((b) => {
    const r = b.getBoundingClientRect();
    const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return t === b || b.contains(t);
  });
  expect(libre).toBe(true);
});

test("login del personal: mensajes en palabras", async ({ request }) => {
  const r = await request.post("/api/auth/staff-login", { data: { usuario: "2235550001", password: "x" } });
  expect((await r.json()).error).toBe("Ese teléfono no es del personal.");
});

test("el panel sin sesión lleva a ingresar", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/acceso/);
});

test("PWA instalable: manifiesto, íconos y service worker", async ({ page, request }) => {
  const m = await (await request.get("/manifest.webmanifest")).json();
  expect(m.name).toBeTruthy();
  expect(m.display).toBe("standalone");
  expect(m.icons.some((i: { sizes: string }) => i.sizes.includes("512"))).toBe(true);
  expect((await request.get("/sw.js")).ok()).toBe(true);
  await page.goto("/menu");
  await expect.poll(() => page.evaluate(async () => Boolean(await navigator.serviceWorker?.getRegistration())), { timeout: 20_000 }).toBe(true);
});

test("limpieza de datos de prueba @limpiar", async () => {
  // No hace nada: con E2E_DB=1, al terminar se corre global-teardown, que borra lo que haya quedado.
});
