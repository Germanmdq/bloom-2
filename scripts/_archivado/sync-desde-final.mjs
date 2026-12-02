#!/usr/bin/env node
/*
 * ⛔ NO CORRER. ARCHIVADO EL 2026-12-02.
 * Desde el 2/12/2026 "bloom nuevo" es la base de PRODUCCIÓN con ventas reales. Este script BORRA todo "bloom nuevo"
 * y lo reemplaza con "bloom final": perdería las ventas, clientes y saldos reales. Queda solo como referencia.
 */
/**
 * npm run sync:desde-final                 → copia completa "bloom final" → "bloom nuevo" (pide escribir SI)
 * npm run sync:desde-final -- --revisar    → solo compara y lista saldos que no cuadran; no escribe nada
 * npm run sync:desde-final -- --conservar-admin=TELÉFONO
 *                                          → conserva además esa cuenta ADMIN de "bloom nuevo"
 *
 * Usa la sesión de la CLI de Supabase (npx supabase login). No usa ni muestra claves.
 * "bloom final" se lee SIEMPRE con --read-only. Borra lo que haya en "bloom nuevo", sin backup, salvo reservas, ajustes propios y teléfonos del personal.
 */
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { copiar, SQL_NO_CUADRAN, SQL_RESUMEN } from "./sync-core.mjs";

console.error("⛔ Archivado: no se corre. \"bloom nuevo\" es producción y nada la reemplaza.");
process.exit(1);

const FINAL = "elvifblvjvcbwabhrlco"; // base del local: solo lectura, siempre
const NUEVO = "zcgctaqzqcpqopforttc"; // base de bloom-2: única que se escribe

const args = process.argv.slice(2);
const revisar = args.includes("--revisar");
const conservar = args.find((a) => a.startsWith("--conservar-admin="))?.split("=")[1]?.replace(/\D/g, "") || null;
const desconocidos = args.filter((a) => a !== "--revisar" && !a.startsWith("--conservar-admin="));
if (desconocidos.length) {
  console.error(`Opción desconocida: ${desconocidos.join(" ")}`);
  process.exit(1);
}

const dir = await mkdtemp(join(tmpdir(), "bloom-sync-"));

async function consulta(ref, sql, soloLectura) {
  if (!soloLectura && ref !== NUEVO) throw new Error("Bloqueado: solo se puede escribir en \"bloom nuevo\".");
  const archivo = join(dir, "consulta.sql");
  await writeFile(archivo, sql, { mode: 0o600 });
  const cli = ["-y", "supabase@3.4.0", "--workdir", dir, "db", "query", `--remote=${ref}`, "-f", archivo, "--output-format", "json"];
  cli.push(soloLectura ? "--read-only" : "--yes");
  const { code, out, err } = await new Promise((ok, mal) => {
    const p = spawn("npx", cli, { stdio: ["ignore", "pipe", "pipe"] });
    const o = [], e = [];
    p.stdout.on("data", (d) => o.push(d));
    p.stderr.on("data", (d) => e.push(d));
    p.on("error", mal);
    p.on("close", (c) => ok({ code: c, out: Buffer.concat(o).toString("utf8"), err: Buffer.concat(e).toString("utf8") }));
  });
  let json = null;
  try { json = JSON.parse(out.slice(out.indexOf("{"))); } catch { /* se informa abajo */ }
  if (code !== 0 || json?.error || !json) {
    // Solo el mensaje: nunca la consulta, que puede tener datos de clientes.
    const msg = json?.error?.message ?? err.split("\n").find((l) => /error/i.test(l)) ?? "respuesta inesperada de la CLI";
    throw new Error(String(msg).slice(0, 300));
  }
  return json.rows ?? [];
}

const con = {
  leer: (sql) => consulta(FINAL, sql, true),
  leerDestino: (sql) => consulta(NUEVO, sql, true),
  escribir: (sql) => consulta(NUEVO, sql, false),
};

const plata = (n) => `$${Number(n).toLocaleString("es-AR")}`;
const fila = (nombre, r) =>
  console.log(`${nombre}: ${r.pedidos} pedidos · ${r.clientes} clientes · ${r.personal} personal · ${r.productos} productos · ${r.usuarios} usuarios · saldos ${plata(r.saldo)}`);

async function comparar() {
  const [a, b] = [(await con.leer(SQL_RESUMEN))[0].r, (await con.leerDestino(SQL_RESUMEN))[0].r];
  fila("bloom final", a);
  fila("bloom nuevo", b);
  return [a, b];
}

try {
  console.log("== Antes");
  await comparar();

  if (!revisar) {
    console.log(`\nSe va a BORRAR TODO lo que hay en "bloom nuevo" (${NUEVO}): pedidos, clientes, productos, mesas y usuarios.`);
    console.log("No se tocan: las reservas, los ajustes de bloom-2 (salvo el plato del día) ni los teléfonos cargados al personal.");
    console.log("Es definitivo y no hay backup. Después se carga la copia de \"bloom final\", que no se modifica.");
    console.log(conservar ? `Se conserva la cuenta ADMIN con teléfono terminado en ${conservar.slice(-4)}.` : "No se conserva ninguna cuenta de \"bloom nuevo\".");
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const r = await Promise.race([rl.question("Escribí SI para continuar: "), new Promise((ok) => rl.once("close", () => ok("")))]);
    rl.close();
    if (String(r).trim() !== "SI") {
      console.log("\nCancelado. No se borró nada.");
      process.exitCode = 1;
    } else {
      await copiar(con, { conservar, avisar: (m) => console.log(m) });
      console.log("\n== Después (copia verificada antes de confirmar)");
      const [a, b] = await comparar();
      if (a.pedidos !== b.pedidos || Number(a.saldo) !== Number(b.saldo)) {
        console.log("El local siguió cargando pedidos durante la copia: volvé a correrla con el local cerrado.");
      }
    }
  }

  if (process.exitCode !== 1) {
    const malos = await con.leerDestino(SQL_NO_CUADRAN).then((f) => f[0].r).catch(() => null);
    if (!malos) console.log("\nSaldos: falta aplicar la migración en \"bloom nuevo\".");
    else {
      console.log(`\n== Clientes cuyo saldo no cuadra: ${malos.length} (no se corrige nada)`);
      for (const m of malos) console.log(`${m.nombre}: guardado ${plata(m.saldo)} · pedidos ${plata(m.pedidos)} − abonos ${plata(m.abonos)} · diferencia ${plata(m.diferencia)}`);
    }
  }
} catch (e) {
  console.error(`\nERROR: ${e.message}`);
  process.exitCode = 1;
} finally {
  await rm(dir, { recursive: true, force: true });
}
