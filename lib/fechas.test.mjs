import test from "node:test";
import assert from "node:assert/strict";
import { rangoPeriodo } from "./fechas.ts";

test("los períodos usan la medianoche argentina", () => {
  // Domingo 29/11/2026 23:30 en Argentina = lunes 02:30 UTC
  const ahora = new Date("2026-11-30T02:30:00Z");
  assert.equal(rangoPeriodo("hoy", ahora).desde.toISOString(), "2026-11-29T03:00:00.000Z");
  assert.equal(rangoPeriodo("hoy", ahora).hasta.toISOString(), "2026-11-30T03:00:00.000Z");
  assert.equal(rangoPeriodo("semana", ahora).desde.toISOString(), "2026-11-23T03:00:00.000Z");
  assert.equal(rangoPeriodo("mes", ahora).desde.toISOString(), "2026-11-01T03:00:00.000Z");
});
