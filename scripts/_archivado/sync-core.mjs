/*
 * ⛔ NO CORRER. ARCHIVADO EL 2026-12-02.
 * Desde el 2/12/2026 "bloom nuevo" es la base de PRODUCCIÓN con ventas reales. Este script BORRA todo "bloom nuevo"
 * y lo reemplaza con "bloom final": perdería las ventas, clientes y saldos reales. Queda solo como referencia.
 */
/**
 * Lógica de la copia "bloom final" → "bloom nuevo", separada de la conexión para poder probarla.
 * `leer(sql)`     → filas de "bloom final" (siempre solo lectura)
 * `leerDestino(sql)` / `escribir(sql)` → "bloom nuevo"
 */
import { randomBytes } from "node:crypto";

const ident = (s) => `"${String(s).replace(/"/g, '""')}"`;
const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;
/** Texto en SQL con una marca al azar que no puede aparecer en los datos. */
const dolar = (texto) => {
  const tag = `$d${randomBytes(12).toString("hex")}$`;
  return `${tag}${texto}${tag}`;
};

/** Tablas que existen solo en bloom-2 y NO se borran al sincronizar. */
export const TABLAS_PROPIAS = ["reservations", "menu_notifications", "invoice_upload_tokens", "invoice_captures"];

export const SQL_TABLAS = `select json_agg(c.relname order by c.relname) as r from pg_class c
  where c.relnamespace='public'::regnamespace and c.relkind='r'`;

export const SQL_COLUMNAS = `select json_agg(json_build_object('t', n.nspname||'.'||c.relname, 'c', a.attname) order by a.attnum) as r
  from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace
  where a.attnum>0 and not a.attisdropped and a.attgenerated='' and c.relkind='r'
    and (n.nspname='public' or (n.nspname='auth' and c.relname in ('users','identities')))`;

/** Dependencias entre tablas de "bloom nuevo": primero se cargan las que otras necesitan. */
export const SQL_DEPENDENCIAS = `select coalesce(json_agg(distinct jsonb_build_object('hija', h.relname, 'madre', m.relname)), '[]') as r
  from pg_constraint c join pg_class h on h.oid=c.conrelid join pg_class m on m.oid=c.confrelid
  where c.contype='f' and h.relnamespace='public'::regnamespace and m.relnamespace='public'::regnamespace and h.oid<>m.oid`;

export function ordenar(tablas, dependencias) {
  const orden = [];
  const visitando = new Set();
  const visitar = (t) => {
    if (orden.includes(t)) return;
    if (visitando.has(t)) throw new Error(`Dependencia circular en ${t}. No se borró nada.`);
    visitando.add(t);
    for (const d of dependencias) if (d.hija === t && tablas.includes(d.madre)) visitar(d.madre);
    visitando.delete(t);
    orden.push(t);
  };
  tablas.forEach(visitar);
  return orden;
}

export const SQL_RESUMEN = `select json_build_object(
  'pedidos',(select count(*) from public.orders),
  'clientes',(select count(*) from public.profiles where is_customer),
  'personal',(select count(*) from public.profiles where not is_customer),
  'productos',(select count(*) from public.products),
  'usuarios',(select count(*) from auth.users),
  'saldo',(select coalesce(sum(balance),0) from public.profiles),
  'ultimo_pedido',(select max(created_at) from public.orders)) as r`;

export const SQL_NO_CUADRAN = `select coalesce(json_agg(x order by abs(x.diferencia) desc),'[]') as r from (
  select nombre, saldo, pedidos, abonos, diferencia from public.v_cc_saldos where abs(diferencia) >= 0.01) x`;

/** Estado viejo → estado nuevo. Los pedidos viejos ya se entregaron; la deuda la dan los abonos, no el estado. */
export const SQL_ESTADO = `case lower(coalesce(r.status,'pending'))
  when 'pending' then 'entregado' when 'pending_payment' then 'cancelado'
  else public.normalizar_estado(r.status) end`;
/** El sistema viejo no marcaba \`paid\` hasta mediados de junio: en una venta común, completed/paid = cobrada. */
export const SQL_PAGADO = `case when r.items @> '[{"id":"cc-payment"}]'::jsonb then true
  when coalesce(r.cuenta_corriente,false) or coalesce(r.payment_method,'')='CUENTA_CORRIENTE' then coalesce(r.paid,false)
  when lower(r.status) in ('completed','paid') then true else coalesce(r.paid,false) end`;

const uno = (filas) => filas[0].r;

export async function preparar({ leer, leerDestino }) {
  const [tablasO, tablasD, colsO, colsD] = [
    uno(await leer(SQL_TABLAS)), uno(await leerDestino(SQL_TABLAS)),
    uno(await leer(SQL_COLUMNAS)), uno(await leerDestino(SQL_COLUMNAS)),
  ];
  if (!colsD.some((c) => c.t === "public.orders" && c.c === "estado_original")) {
    throw new Error("A \"bloom nuevo\" le falta la migración 20261201000000_base_unificada.sql. No se borró nada.");
  }
  const faltan = tablasO.filter((t) => !tablasD.includes(t));
  if (faltan.length) throw new Error(`"bloom nuevo" no tiene estas tablas: ${faltan.join(", ")}. No se borró nada.`);

  const orden = ordenar(tablasO, uno(await leerDestino(SQL_DEPENDENCIAS)));
  const tablas = ["auth.users", "auth.identities", ...orden.map((t) => `public.${t}`)];
  const de = (cols, t) => cols.filter((c) => c.t === t).map((c) => c.c);
  const plan = tablas.map((t) => {
    const origen = de(colsO, t);
    const destino = de(colsD, t);
    const perdidas = origen.filter((c) => !destino.includes(c));
    if (perdidas.length && t !== "public.customers") {
      throw new Error(`Columnas de ${t} sin lugar en el destino: ${perdidas.join(", ")}. No se borró nada.`);
    }
    return { tabla: t, columnas: origen.filter((c) => destino.includes(c)), destino };
  });
  const chocan = TABLAS_PROPIAS.filter((t) => tablasO.includes(t));
  if (chocan.length) throw new Error(`"bloom final" ahora también tiene ${chocan.join(", ")}. Hay que decidir cuál vale. No se borró nada.`);
  return { plan, tablasDestino: tablasD.filter((t) => !TABLAS_PROPIAS.includes(t)) };
}

/** Lee todo en UNA consulta: pedidos, saldos y usuarios quedan del mismo instante. */
export async function leerTodo({ leer }, plan) {
  const partes = plan.map(({ tabla }) => {
    const [s, t] = tabla.split(".");
    return `${lit(tabla)}, (select coalesce(json_agg(x), '[]') from ${ident(s)}.${ident(t)} x)`;
  });
  // json (texto) en un solo objeto: unir bloques jsonb con || recopia todo en cada paso y agota el tiempo.
  if (partes.length > 50) throw new Error("Demasiadas tablas para leerlas en una sola consulta. No se borró nada.");
  return uno(await leer(`select json_build_object(${partes.join(", ")}) as r`));
}

export function armarCarga(datos, limite = 400_000) {
  const lotes = [];
  let filas = [];
  let largo = 0;
  const cerrar = () => {
    if (!filas.length) return;
    lotes.push(`insert into sync_staging.filas(tabla, fila)
      select e->>'t', e->'f' from jsonb_array_elements(${dolar(`[${filas.join(",")}]`)}::jsonb) e`);
    filas = [];
    largo = 0;
  };
  for (const [t, lista] of Object.entries(datos)) {
    for (const f of lista) {
      const texto = JSON.stringify({ t, f });
      if (largo + texto.length > limite) cerrar();
      filas.push(texto);
      largo += texto.length;
    }
  }
  cerrar();
  return lotes;
}

/** Borra y recarga en un único bloque: si algo falla o no coincide, Postgres deshace TODO. */
export function armarReemplazo({ plan, tablasDestino, datos, conservar }) {
  const L = [];
  if (conservar) {
    // Admin que existe solo en "bloom nuevo" (opcional, --conservar-admin=TELÉFONO).
    L.push(`select p.id into strict v_admin from public.profiles p
        where p.tel_norm = public.normalizar_telefono(${lit(conservar)}) and not p.is_customer and p.role::text='ADMIN';
      insert into sync_staging.filas(tabla, fila) select 'keep:auth.users', to_jsonb(u) from auth.users u where u.id=v_admin;
      insert into sync_staging.filas(tabla, fila) select 'keep:auth.identities', to_jsonb(i) from auth.identities i where i.user_id=v_admin;
      insert into sync_staging.filas(tabla, fila) select 'keep:public.profiles', to_jsonb(p) from public.profiles p where p.id=v_admin;`);
  }
  // Configuración propia de bloom-2 y teléfonos cargados al personal (con ellos entran en /acceso).
  L.push(`insert into sync_staging.filas(tabla, fila) select 'propio:ajustes', to_jsonb(a) from public.app_settings a;
      insert into sync_staging.filas(tabla, fila)
        select 'propio:telefono', jsonb_build_object('id', p.id, 'phone', p.phone) from public.profiles p where not p.is_customer and p.phone is not null;`);
  L.push(`truncate table ${tablasDestino.map((t) => `public.${ident(t)}`).join(", ")} restart identity;`);
  L.push(`delete from auth.identities where true; delete from auth.users where true;`);
  // El saldo y los estados ya vienen hechos: se pausan los triggers propios SOLO dentro de esta operación
  // (si algo falla, vuelven solos). Las claves foráneas siguen activas durante toda la carga.
  for (const t of tablasDestino) L.push(`alter table public.${ident(t)} disable trigger user;`);

  const insertar = (tabla, columnas, marca, extra = {}) => {
    const [s, t] = tabla.split(".");
    const cols = [...new Set([...columnas, ...Object.keys(extra)])];
    L.push(`insert into ${ident(s)}.${ident(t)} (${cols.map(ident).join(", ")})
      select ${cols.map((c) => extra[c] ?? `r.${ident(c)}`).join(", ")}
      from sync_staging.filas f cross join lateral jsonb_populate_record(null::${ident(s)}.${ident(t)}, f.fila) r
      where f.tabla=${lit(marca)};`);
  };
  for (const { tabla, columnas } of plan) {
    const extra = {};
    if (tabla === "auth.users") {
      // Tokens de un solo uso: no se copian (se deja vacío, que es lo que espera Supabase Auth).
      for (const c of ["confirmation_token", "recovery_token", "email_change_token_new", "email_change_token_current", "reauthentication_token", "phone_change_token"]) {
        if (columnas.includes(c)) extra[c] = "''";
      }
    }
    if (tabla === "public.orders") {
      Object.assign(extra, { status: SQL_ESTADO, estado_original: "r.status", paid: SQL_PAGADO, origen: "'local'" });
    }
    if (tabla === "public.customers") extra.full_name = "f.fila->>'name'";
    insertar(tabla, columnas, tabla, extra);
    if (conservar && ["auth.users", "auth.identities", "public.profiles"].includes(tabla)) {
      insertar(tabla, plan.find((p) => p.tabla === tabla).destino, `keep:${tabla}`);
    }
    if (tabla === "auth.identities") {
      // Los triggers de auth.users (no se pueden pausar) crean perfiles vacíos: van los copiados en su lugar.
      L.push("delete from public.loyalty_members where true; delete from public.profiles where true;");
    }
  }
  // De "bloom final" solo se toma el plato del día; el resto de los ajustes es de bloom-2.
  const ajustes = plan.find((p) => p.tabla === "public.app_settings");
  const propias = (ajustes?.destino ?? []).filter((c) => !["id", "plato_del_dia_id", "plato_dia_price"].includes(c));
  if (propias.length) {
    L.push(`update public.app_settings a set ${propias.map((c) => `${ident(c)} = r.${ident(c)}`).join(", ")}
      from sync_staging.filas f cross join lateral jsonb_populate_record(null::public.app_settings, f.fila) r
      where f.tabla='propio:ajustes' and r.id = a.id;`);
  }
  L.push(`update public.profiles p set phone = f.fila->>'phone' from sync_staging.filas f
      where f.tabla='propio:telefono' and p.id = (f.fila->>'id')::uuid and not p.is_customer and p.phone is null;`);
  // Las reservas quedan; si quien reservó ya no tiene cuenta, siguen con su nombre y teléfono.
  L.push(`if to_regclass('public.reservations') is not null then
      update public.reservations x set customer_id = null
      where customer_id is not null and not exists (select 1 from auth.users u where u.id = x.customer_id);
    end if;`);
  for (const t of tablasDestino) L.push(`alter table public.${ident(t)} enable trigger user;`);
  L.push(`if exists (select 1 from pg_trigger g join pg_class c on c.oid=g.tgrelid
      where c.relnamespace='public'::regnamespace and not g.tgisinternal and g.tgenabled<>'O') then
      raise exception 'Quedó un trigger sin activar'; end if;`);

  // Secuencias.
  L.push(`for s in select n.nspname||'.'||quote_ident(c.relname) tabla, a.attname col,
        pg_get_serial_sequence(quote_ident(n.nspname)||'.'||quote_ident(c.relname), a.attname) seq
      from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relkind='r' and a.attnum>0 and not a.attisdropped
        and pg_get_serial_sequence(quote_ident(n.nspname)||'.'||quote_ident(c.relname), a.attname) is not null loop
      execute format('select setval(%L, coalesce((select max(%I) from %s),0)+1, false)', s.seq, s.col, s.tabla);
    end loop;`);

  // Verificación antes de confirmar.
  for (const { tabla } of plan) {
    const [s, t] = tabla.split(".");
    const suma = conservar && ["auth.users", "auth.identities", "public.profiles"].includes(tabla)
      ? ` + (select count(*) from sync_staging.filas where tabla=${lit(`keep:${tabla}`)})` : "";
    L.push(`if (select count(*) from ${ident(s)}.${ident(t)}) <> ${datos[tabla].length}${suma} then
      raise exception 'No coincide la cantidad de filas en ${tabla}'; end if;`);
  }
  L.push(`if (select coalesce(sum(balance),0) from public.profiles)
      <> (select coalesce(sum((fila->>'balance')::numeric),0) from sync_staging.filas where tabla in ('public.profiles','keep:public.profiles')) then
      raise exception 'No coincide la suma de saldos'; end if;`);
  // Doble control de todas las claves foráneas de una columna.
  L.push(`for s in select con.conname, con.conrelid::regclass::text hija, con.confrelid::regclass::text madre,
        a.attname ch, b.attname cm
      from pg_constraint con
      join pg_attribute a on a.attrelid=con.conrelid and a.attnum=con.conkey[1]
      join pg_attribute b on b.attrelid=con.confrelid and b.attnum=con.confkey[1]
      where con.contype='f' and con.connamespace='public'::regnamespace and cardinality(con.conkey)=1 loop
      execute format('select count(*) from %s h where h.%I is not null and not exists (select 1 from %s m where m.%I = h.%I)',
        s.hija, s.ch, s.madre, s.cm, s.ch) into n;
      if n > 0 then raise exception 'Hay % filas sueltas en % (%)', n, s.hija, s.conname; end if;
    end loop;`);

  return `do ${dolar(`declare v_admin uuid; s record; n bigint;
begin
${L.join("\n")}
end`)}`;
}

export async function copiar(con, { conservar = null, avisar = () => {} } = {}) {
  const { plan, tablasDestino } = await preparar(con);
  avisar("Leyendo \"bloom final\" (solo lectura)…");
  const datos = await leerTodo(con, plan);
  if (!datos["auth.users"]?.length || !datos["public.orders"]?.length || !datos["public.products"]?.length) {
    throw new Error("La lectura de \"bloom final\" vino vacía o incompleta. No se borró nada.");
  }
  try {
    // Esquema temporal fuera de la API, sin permisos para nadie más. Se borra siempre al final.
    await con.escribir(`drop schema if exists sync_staging cascade; create schema sync_staging;
      revoke all on schema sync_staging from public;
      create table sync_staging.filas (tabla text not null, fila jsonb not null);
      alter table sync_staging.filas enable row level security;`);
    const lotes = armarCarga(datos);
    for (let i = 0; i < lotes.length; i++) {
      avisar(`Subiendo datos ${i + 1}/${lotes.length}…`);
      await con.escribir(lotes[i]);
    }
    avisar("Reemplazando y verificando (todo o nada)…");
    await con.escribir(armarReemplazo({ plan, tablasDestino, datos, conservar }));
  } finally {
    await con.escribir("drop schema if exists sync_staging cascade");
  }
  return Object.fromEntries(Object.entries(datos).map(([t, f]) => [t, f.length]));
}
