import { writeFileSync } from "node:fs";
import { hayDB, sql } from "./db";

/** Guarda cómo está la base antes de probar, para dejarla igual al final (solo con E2E_DB=1). */
export default async function globalSetup() {
  if (!hayDB()) return;
  const [r] = sql<{ r: unknown }>(`select json_build_object(
    'mesa', (select to_jsonb(t) from public.salon_tables t where id = 37),
    'contador', (select to_jsonb(c) from public.contador_pedidos c order by dia desc limit 1),
    'pedidos', (select count(*) from public.orders)) as r`);
  writeFileSync("e2e/.estado-previo.json", JSON.stringify(r.r));
}
