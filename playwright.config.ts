import { defineConfig } from "@playwright/test";

/**
 * Revisión de punta a punta contra el sitio publicado (o E2E_URL). Ver e2e/README.md.
 * Dos tamaños: celular (390x844) y compu (1440x900). Sin capturas.
 */
export default defineConfig({
  testDir: "e2e",
  timeout: 120_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  globalSetup: "./e2e/global-setup.ts",
  globalTeardown: "./e2e/global-teardown.ts",
  use: {
    baseURL: process.env.E2E_URL ?? "https://bloom-2-drab.vercel.app",
    channel: "chrome",
    headless: true,
    screenshot: "off",
    video: "off",
    trace: "off",
    locale: "es-AR",
    timezoneId: "America/Argentina/Buenos_Aires",
  },
  projects: [
    { name: "celular", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
    { name: "compu", use: { viewport: { width: 1440, height: 900 } } },
  ],
});
