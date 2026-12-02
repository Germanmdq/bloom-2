import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Acceso a "bloom nuevo" con la CLI de Supabase (la sesión de `npx supabase login`). Solo para preparar y limpiar
 * los datos de prueba (E2E_DB=1): nunca toca otra cosa que lo marcado con NOMBRE_PRUEBA y teléfonos 22355xxxxx.
 */
export const PROYECTO = "zcgctaqzqcpqopforttc";
export const NOMBRE_PRUEBA = "PRUEBA-E2E";
export const hayDB = () => process.env.E2E_DB === "1";
export const hayStaff = () => Boolean(process.env.E2E_STAFF_TELEFONO && process.env.E2E_STAFF_CLAVE);
const dir = mkdtempSync(join(tmpdir(), "bloom-e2e-"));

export function sql<T = Record<string, unknown>>(consulta: string, escribir = false): T[] {
  const f = join(dir, "q.sql");
  writeFileSync(f, consulta);
  const out = execFileSync(
    "npx",
    ["supabase@3.4.0", "--workdir", dir, "db", "query", `--remote=${PROYECTO}`, "-f", f, escribir ? "--yes" : "--read-only", "--output-format", "json"],
    { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" },
  );
  const json = JSON.parse(out);
  if (json?._tag === "Error") throw new Error(JSON.stringify(json.error).slice(0, 400));
  return (json.rows ?? []) as T[];
}

/** Teléfono de prueba distinto en cada corrida: 22355 + 5 dígitos. */
export function telefonoPrueba(n: number) {
  return `22355${String(((Date.now() / 1000) | 0) % 100000 + n * 11).slice(-5).padStart(5, "0")}`;
}

/** Datos de un pedido de prueba (para comprobar lo que se guardó). */
export function pedido(id: string) {
  const [r] = sql<{ r: { st: string; medio: string; pagado: boolean; cc: boolean; total: number; ticket: string[] | null } }>(
    `select json_build_object('st',status,'medio',payment_method,'pagado',paid,'cc',es_cc,'total',total,
      'ticket',(select json_agg(k.status) from public.kitchen_tickets k where k.order_id=o.id)) as r
     from public.orders o where id='${id.replace(/[^0-9a-f-]/gi, "")}' and customer_name like '${NOMBRE_PRUEBA}%'`,
  );
  return r?.r;
}

/** Cambia el estado de un pedido de prueba desde la base (sin sesión de staff), como lo haría el servidor. */
export function cambiarEstado(id: string, estado: string) {
  sql(`update public.orders set status='${estado.replace(/\W/g, "")}' where id='${id.replace(/[^0-9a-f-]/gi, "")}' and customer_name like '${NOMBRE_PRUEBA}%' and origen='web'`, true);
}
