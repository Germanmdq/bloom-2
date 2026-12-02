import { chromium, expect, test } from "@playwright/test";
import { entrarComoCliente, hacerPedido } from "./acciones";
import { cambiarEstado, editarPedido, hayDB, itemsDe, NOMBRE_PRUEBA, otroProducto, pedido, sql, telefonoPrueba } from "./db";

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
  tomado: "¡Bloom tomó tu pedido y ya lo estamos preparando!",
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
    const pasos = forma === "delivery" ? ["tomado", "en_camino", "entregado"] : ["tomado", "listo", "entregado"];
    for (const e of pasos) {
      cambiarEstado(id, e);
      await expect(cuenta.locator("[data-sonner-toast]", { hasText: avisos[e] }).first()).toBeVisible();
      if (e === "tomado" && forma === "retiro") {
        // Edición: se agrega un producto, se quita el que había y cambia la nota; el cliente lo ve sin recargar.
        const antes = itemsDe(id)!;
        const nuevo = otroProducto(antes.items.map((i) => i.id))!;
        const r = editarPedido(id, [{ id: nuevo.id, name: nuevo.name, price: Number(nuevo.price), quantity: 2 }], "PRUEBA nota editada")!;
        const total = Number(nuevo.price) * 2;
        expect(Number(r.total)).toBe(total);
        const despues = itemsDe(id)!;
        expect(despues.items.filter((i) => i.id !== "meta-customer").map((i) => i.name)).toEqual([nuevo.name]);
        expect([despues.nota, despues.ediciones]).toEqual(["PRUEBA nota editada", 1]);
        expect(Number(pedido(id).total)).toBe(total);
        await expect(cuenta.locator(`[data-pedido="${id}"]`)).toContainText(new Intl.NumberFormat("es-AR").format(total), { timeout: 20_000 });
      }
    }
    await expect(cuenta.locator(`[data-pedido="${id}"]`, { hasText: "Entregado" })).toBeVisible();
    expect(await cuenta.evaluate(() => (window as any).__sinRecargar)).toBe(true);
    expect(pedido(id).pagado).toBe(false); // entregado y sin cobrar: lo cobra el staff con "Marcar cobrado"
  });
}

test("Mi cuenta: editar datos y la cuenta corriente solo aparece si debe", async ({ page }) => {
  await entrarComoCliente(page, TEL);
  await page.goto("/cuenta");
  await expect(page.locator("[data-saldo]")).toHaveCount(0);
  await expect(page.getByText(/Al día|Sin saldo pendiente|Mi cuenta corriente/)).toHaveCount(0);
  await page.getByRole("button", { name: "Editar" }).click();
  await page.getByLabel(/Dirección/).fill("Calle de prueba 456");
  await page.getByRole("button", { name: /GUARDAR/i }).click();
  await page.waitForURL((u) => u.pathname === "/menu");
  await page.goto("/cuenta");
  await expect(page.getByText("Calle de prueba 456")).toBeVisible();
  // Con una deuda (pedido a cuenta de prueba de $1.234): aparece la card con el mismo saldo que ve el panel.
  sql(`insert into public.orders (customer_id, customer_name, items, total, status, paid, cuenta_corriente, origen, order_type)
       select id, '${NOMBRE_PRUEBA}', '[]'::jsonb, 1234, 'entregado', false, true, 'local', 'LOCAL' from public.profiles
       where tel_norm = '${TEL}' and full_name like '${NOMBRE_PRUEBA}%' and is_customer`, true);
  await page.reload();
  await expect(page.locator("[data-saldo]")).toContainText("Tenés un saldo de $1.234");
  await page.locator("[data-saldo] summary").click();
  await expect(page.locator("[data-saldo]")).toContainText("Pedido a cuenta");
});

test("la sesión sigue al cerrar y reabrir el navegador, y con el acceso vencido", async ({ browser }, info) => {
  const dir = info.outputPath("perfil");
  const abrir = () => chromium.launchPersistentContext(dir, { channel: "chrome", headless: true, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, baseURL: info.project.use.baseURL });
  let ctx = await abrir();
  await entrarComoCliente(ctx.pages()[0] ?? (await ctx.newPage()), TEL);
  await ctx.close();
  ctx = await abrir();
  let p = ctx.pages()[0] ?? (await ctx.newPage());
  await p.goto("/cuenta");
  await expect(p).toHaveURL(/\/cuenta/);
  // La cookie la vuelve a escribir el servidor con vencimiento largo (Safari recorta a 7 días las que escribe la página).
  const sesion = (await ctx.cookies()).filter((c) => /^sb-.*-auth-token/.test(c.name));
  expect(sesion.length).toBeGreaterThan(0);
  for (const c of sesion) expect((c.expires * 1000 - Date.now()) / 864e5).toBeGreaterThan(300);
  // Simula que pasó más de una hora: el acceso vence y se renueva solo.
  const valor = sesion.sort((a, b) => a.name.localeCompare(b.name)).map((c) => c.value).join("");
  const ses = JSON.parse(Buffer.from(valor.replace(/^base64-/, ""), "base64url").toString());
  ses.expires_at = Math.floor(Date.now() / 1000) - 60;
  const nuevo = "base64-" + Buffer.from(JSON.stringify(ses)).toString("base64url");
  await ctx.clearCookies({ name: /^sb-.*auth-token/ });
  const base = sesion[0];
  const partes = nuevo.match(/.{1,3180}/g)!;
  await ctx.addCookies(partes.length === 1
    ? [{ ...base, name: base.name.replace(/\.\d+$/, ""), value: nuevo }]
    : partes.map((v, i) => ({ ...base, name: base.name.replace(/\.\d+$/, "") + "." + i, value: v })));
  await p.goto("/cuenta");
  await expect(p).toHaveURL(/\/cuenta/);
  await ctx.close();
  ctx = await abrir();
  p = ctx.pages()[0] ?? (await ctx.newPage());
  await p.goto("/cuenta");
  await expect(p).toHaveURL(/\/cuenta/);
  await ctx.close();
  void browser;
});

test("Cerrar sesión: está al final de Mi cuenta, pide confirmación y deja afuera", async ({ page }) => {
  await entrarComoCliente(page, TEL);
  await page.goto("/cuenta");
  await expect(page.getByRole("button", { name: /Salir/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await page.getByRole("button", { name: "No" }).click();
  await expect(page).toHaveURL(/\/cuenta/);
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await page.getByRole("button", { name: "Sí, cerrar sesión" }).click();
  await page.waitForURL(/\/acceso/);
  await page.goto("/cuenta");
  await expect(page).toHaveURL(/\/acceso/);
  await entrarComoCliente(page, TEL); // vuelve a entrar solo con el teléfono
});
