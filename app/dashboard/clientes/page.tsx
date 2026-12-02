"use client";

import { InputBase } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/native-select";
import { Button } from "@/components/base/buttons/button";
import { VistaCuenta } from "@/components/cuenta/VistaCuenta";
import type { CuentaCliente } from "@/lib/cuenta-cliente";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconAlertCircle, IconChevronDown, IconCircleCheck, IconEdit, IconEye, IconLoader2, IconPhone, IconReceipt, IconSearch, IconUserPlus, IconUsers, IconX } from "@tabler/icons-react";
import { toast } from "sonner";
import { useEscape } from "@/lib/hooks/useEscape";
import type { Abono, PedidoCuenta, SaldoCliente } from "@/lib/cuenta-corriente";
import { formatARS } from "@/lib/format";
import { formatPhone } from "@/lib/phone";

type Ficha = {
  id: string;
  nombre: string;
  telefono: string | null;
  direccion: string | null;
  cuit: string | null;
  nacimiento: string | null;
  sellos: number;
  saldo: number;
  diferencia: number;
  pedidos: PedidoCuenta[];
  abonos: Abono[];
};

const METODOS = [
  { id: "CASH", label: "Efectivo" },
  { id: "MERCADO_PAGO", label: "Mercado Pago" },
  { id: "SANTANDER_RIO", label: "Santander" },
];

/** Estado del pedido en palabras. */
function enPalabras(p: PedidoCuenta) {
  if (p.estado_pago === "pagado") return "Pagado";
  if (p.estado_pago === "impago") return `Sin pagar — ${formatARS(p.total)}`;
  return `Pagó ${formatARS(p.pagado)} de ${formatARS(p.total)} — falta ${formatARS(p.falta)}`;
}

const fecha = (iso: string) =>
  new Date(iso).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "America/Argentina/Buenos_Aires" });
const sinTildes = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

async function pedir<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init }).catch(() => null);
  if (!res) throw new Error("Sin conexión. Probá de nuevo.");
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? "No se pudo completar. Probá de nuevo.");
  return json as T;
}

export default function ClientesPage() {
  const [clientes, setClientes] = useState<SaldoCliente[] | null>(null);
  const [error, setError] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [orden, setOrden] = useState<"saldo" | "pedidos" | "nombre">("saldo");
  const [grupos, setGrupos] = useState({ deuda: true, resto: false });
  const [abierto, setAbierto] = useState<string | null>(null);
  const [alta, setAlta] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setClientes((await pedir<{ clientes: SaldoCliente[] }>("/api/clientes")).clientes);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void cargar();
    setAbierto(new URLSearchParams(window.location.search).get("id"));
  }, [cargar]);

  const visibles = useMemo(() => {
    const texto = sinTildes(busqueda.trim());
    const digitos = busqueda.replace(/\D/g, "");
    const porNombre = (a: SaldoCliente, b: SaldoCliente) => a.nombre.localeCompare(b.nombre, "es");
    return (clientes ?? [])
      .filter((c) => !texto || sinTildes(c.nombre).includes(texto) ||
        (digitos.length >= 3 && (c.telefono ?? "").replace(/\D/g, "").includes(digitos)))
      .sort((a, b) =>
        orden === "nombre" ? porNombre(a, b)
          : orden === "pedidos" ? b.cantidadPedidos - a.cantidadPedidos || porNombre(a, b)
          : Math.max(0, b.saldo) - Math.max(0, a.saldo) || porNombre(a, b));
  }, [clientes, busqueda, orden]);

  // Primero los que tienen deuda. Al buscar, se abren los dos grupos.
  const secciones = [
    { clave: "deuda" as const, titulo: "Con deuda", lista: visibles.filter((c) => c.saldo > 0) },
    { clave: "resto" as const, titulo: "Sin deuda", lista: visibles.filter((c) => c.saldo <= 0) },
  ];
  const adeudado = (clientes ?? []).reduce((t, c) => t + Math.max(0, c.saldo), 0);

  return (
    <div className="min-h-full pb-20">
      <div className="mb-6 flex flex-col items-start justify-between gap-4 md:flex-row md:items-center">
        <div>
          <h2 className="mb-1 text-3xl font-semibold leading-none tracking-tight text-text-primary sm:text-4xl">CLIENTES</h2>
          <p className="text-base font-semibold text-text-secondary">
            Total adeudado: <span className="font-semibold text-text-primary">{clientes ? formatARS(adeudado) : "…"}</span>
          </p>
        </div>

        <div className="flex w-full flex-wrap gap-3 md:w-auto md:flex-nowrap">
          <div className="relative w-full md:w-auto md:flex-1">
            <IconSearch className="pointer-events-none absolute z-10 left-4 top-1/2 -translate-y-1/2 text-text-secondary" size={18} />
            <InputBase
              type="search" placeholder="Nombre o teléfono" aria-label="Buscar por nombre o teléfono"
              value={busqueda} onChange={(e) => setBusqueda(e.target.value)}
              size="large" fieldClassName="w-full pl-12"
            />
          </div>
            <NativeSelect
              value={orden} aria-label="Ordenar por"
              onChange={(e) => setOrden(e.target.value as typeof orden)}
              className="flex-1 sm:w-36 sm:flex-none"
            >
              <option value="saldo">Saldo</option>
              <option value="pedidos">Pedidos</option>
              <option value="nombre">Nombre</option>
            </NativeSelect>
          <Button
            onClick={() => setAlta(true)}
            variant="primary" size="large" type="submit"
          >
            <IconUserPlus size={14} /> Nuevo Cliente
          </Button>
        </div>
      </div>

      {error ? (
        <div className="flex flex-col items-center gap-4 py-20 text-center">
          <p className="text-base font-semibold text-red-600">{error}</p>
          <Button onClick={() => void cargar()} variant="primary" size="large" type="submit">Reintentar</Button>
        </div>
      ) : !clientes ? (
        <IconLoader2 className="mx-auto my-20 animate-spin text-text-tertiary" size={48} />
      ) : visibles.length === 0 ? (
        <p className="py-20 text-center text-base font-semibold text-text-secondary">No se encontraron coincidencias</p>
      ) : (
        <div className="space-y-5">
          {secciones.filter((g) => g.lista.length > 0).map((g) => (
            <GrupoClientes
              key={`${g.clave}-${busqueda}`}
              deuda={g.clave === "deuda"}
              titulo={g.titulo}
              lista={g.lista}
              abierto={Boolean(busqueda.trim()) || grupos[g.clave]}
              alternar={() => setGrupos((v) => ({ ...v, [g.clave]: !v[g.clave] }))}
              elegir={setAbierto}
            />
          ))}
        </div>
      )}

      {abierto && <FichaCliente key={abierto} id={abierto} cerrar={() => { setAbierto(null); void cargar(); }} />}
      {alta && <AltaCliente cerrar={() => setAlta(false)} creado={(id) => { setAlta(false); setAbierto(id); }} />}
    </div>
  );
}

function GrupoClientes({ deuda, titulo, lista, abierto, alternar, elegir }: {
  deuda: boolean; titulo: string; lista: SaldoCliente[]; abierto: boolean; alternar: () => void; elegir: (id: string) => void;
}) {
  const [limite, setLimite] = useState(50); // son cientos de clientes: se dibujan de a tandas
  return (
    <div className={`overflow-hidden rounded-2xl border ${deuda ? "border-red-100 bg-red-50/30" : "border-border-table bg-white/60"}`}>
      <button type="button" aria-expanded={abierto} onClick={alternar} className="flex w-full items-center justify-between gap-4 px-4 py-4 text-left transition-colors hover:bg-white/70 sm:px-6 sm:py-5">
        <div className="flex items-center gap-3">
          <div className={`flex h-11 w-11 items-center justify-center rounded-2xl ${deuda ? "bg-red-100 text-red-600" : "bg-background-secondary-default text-text-secondary"}`}>
            {deuda ? <IconAlertCircle size={21} /> : <IconUsers size={21} />}
          </div>
          <div>
            <h3 className="font-semibold tracking-tight text-text-primary">{titulo}</h3>
            <p className="text-sm font-semibold text-text-secondary">{lista.length} cliente{lista.length === 1 ? "" : "s"}</p>
          </div>
        </div>
        <IconChevronDown className={`text-text-secondary transition-transform ${abierto ? "rotate-180" : ""}`} size={22} />
      </button>
      {abierto && (
        <div className="divide-y divide-border-table bg-background-primary-default">
          {lista.slice(0, limite).map((c) => (
            <button
              type="button" key={c.id} onClick={() => elegir(c.id)}
              className="group flex w-full items-center gap-3 px-4 py-4 text-left transition-colors hover:bg-background-secondary-default sm:gap-5 sm:px-5"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-background-secondary-default text-xl font-semibold text-text-secondary group-hover:bg-accent-600 group-hover:text-accent-200 sm:h-12 sm:w-12">
                {c.nombre[0]?.toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="break-words font-semibold leading-tight text-text-primary">{c.nombre}</h3>
                <p className="mt-1 flex items-center gap-2 text-sm font-semibold text-text-secondary">
                  <IconPhone size={12} className="opacity-40" /> {c.telefono ? formatPhone(c.telefono) : "Sin teléfono"}
                </p>
              </div>
              <p className={`shrink-0 text-right text-base font-semibold ${c.saldo > 0 ? "text-red-600" : "text-text-primary"}`}>
                {c.saldo > 0 ? formatARS(c.saldo) : c.saldo < 0 ? `A favor ${formatARS(-c.saldo)}` : "Al día"}
              </p>
            </button>
          ))}
          {lista.length > limite && (
            <button onClick={() => setLimite((n) => n + 100)} className="min-h-[52px] w-full text-sm font-semibold text-text-secondary hover:bg-background-secondary-default">
              Ver más ({lista.length - limite})
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const COLOR = {
  impago: "border-red-200 bg-red-50/80 text-red-700",
  parcial: "border-amber-200 bg-amber-50/80 text-amber-800",
  pagado: "border-emerald-100 bg-emerald-50/70 text-emerald-700",
} as const;

function Pedido({ p }: { p: PedidoCuenta }) {
  return (
    <li className={`rounded-2xl border p-4 sm:p-5 ${COLOR[p.estado_pago]}`}>
      <p className="text-sm font-semibold text-text-secondary">{fecha(p.created_at)}</p>
      {p.items.length > 0 && <p className="text-base font-semibold text-text-primary">{p.items.map((i) => `${i.quantity}× ${i.name}`).join(" · ")}</p>}
      <p className="mt-1 text-base font-semibold">{enPalabras(p)}</p>
    </li>
  );
}

function FichaCliente({ id, cerrar }: { id: string; cerrar: () => void }) {
  const [f, setF] = useState<Ficha | null>(null);
  const [error, setError] = useState("");
  const [editando, setEditando] = useState(false);
  const [comoCliente, setComoCliente] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setF(await pedir<Ficha>(`/api/clientes?clientId=${encodeURIComponent(id)}`));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);
  useEffect(() => { void cargar(); }, [cargar]);
  useEscape(() => {
    if (comoCliente) setComoCliente(false);
    else if (editando) setEditando(false);
    else cerrar();
  });

  const de = (estado: PedidoCuenta["estado_pago"]) => (f?.pedidos ?? []).filter((p) => p.estado_pago === estado);
  const pendientes = [...de("impago"), ...de("parcial")]; // cada grupo, del más viejo al más nuevo
  const pagados = de("pagado").reverse();
  const boton = "flex min-h-11 items-center gap-1.5 rounded-xl bg-white/10 px-4 text-sm font-semibold text-white transition-all hover:bg-white/20";

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center sm:p-6">
      <div onClick={cerrar} className="absolute inset-0 bg-black/70 " />
      <div role="dialog" aria-modal="true" aria-label="Ficha del cliente" className="relative max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-background-primary-default shadow-dropdown sm:rounded-2xl">
        <div className="relative overflow-hidden bg-accent-700 p-5 sm:p-8">
          <div className="flex items-start gap-4 sm:gap-6">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-3xl font-semibold text-accent-200 shadow-dropdown">
              {f?.nombre[0]?.toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="break-words text-2xl font-semibold leading-tight text-white">{f?.nombre ?? "Cargando…"}</h2>
              {f && (
                <>
                  <p className="mt-1 text-3xl font-semibold text-accent-200 sm:text-4xl">
                    {f.saldo > 0 ? `Debe ${formatARS(f.saldo)}` : f.saldo < 0 ? `A favor ${formatARS(-f.saldo)}` : "Al día"}
                  </p>
                  {f.telefono
                    ? <a href={`tel:${f.telefono}`} className="mt-1 inline-flex min-h-11 items-center gap-2 text-base font-semibold text-white/80"><IconPhone size={14} /> {formatPhone(f.telefono)}</a>
                    : <p className="mt-2 text-base font-semibold text-white/80">Sin teléfono</p>}
                </>
              )}
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {f && <button onClick={() => setEditando((v) => !v)} className={boton}><IconEdit size={14} /> Editar datos</button>}
            {f && <button onClick={() => setComoCliente(true)} className={boton}><IconEye size={14} /> Ver como lo ve el cliente</button>}
            <button onClick={cerrar} className={boton}><IconX size={14} /> Cerrar</button>
          </div>
          {f && editando && <EditarDatos ficha={f} listo={() => { setEditando(false); void cargar(); }} />}
        </div>

        <div className="space-y-5 p-4 sm:p-8">
          {error && (
            <p className="rounded-2xl bg-red-50 p-4 text-base font-semibold text-red-700">
              {error} <button onClick={() => void cargar()} className="min-h-11 underline">Reintentar</button>
            </p>
          )}
          {!f && !error && <IconLoader2 className="mx-auto my-12 animate-spin text-text-tertiary" size={48} />}
          {f && (
            <>
              {f.diferencia !== 0 && (
                <p className="rounded-2xl border border-border-table bg-background-secondary-default p-4 text-base font-semibold text-text-primary">
                  El saldo guardado no coincide con los pedidos y los pagos: hay {formatARS(Math.abs(f.diferencia))}{" "}
                  {f.diferencia > 0 ? "de deuda sin detalle" : "descontados sin un pago registrado"}.
                </p>
              )}
              {f.saldo > 0 && <RegistrarPago key={f.saldo} ficha={f} listo={() => void cargar()} />}
              {pendientes.length > 0 && <ul className="space-y-3">{pendientes.map((p) => <Pedido key={p.id} p={p} />)}</ul>}
              {pagados.length > 0 && <PedidosPagados lista={pagados} />}

              <section className="rounded-2xl border border-border-table bg-background-primary-default p-5 shadow-sm">
                <h4 className="text-lg font-semibold text-text-primary">Abonos</h4>
                {f.abonos.length === 0 ? (
                  <p className="mt-2 text-base font-semibold text-text-secondary">Todavía no hay abonos.</p>
                ) : (
                  <ul className="divide-y divide-border-table">
                    {f.abonos.map((a) => (
                      <li key={a.id} className="flex justify-between gap-3 py-2.5 text-base">
                        <span className="font-semibold text-text-secondary">{fecha(a.created_at)}</span>
                        <span className="font-semibold text-text-primary">{formatARS(a.total)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
        </div>
      </div>
      {f && comoCliente && <ComoCliente ficha={f} cerrar={() => setComoCliente(false)} />}
    </div>
  );
}

/** Se dibujan recién al abrir, y de a 50: hay clientes con muchos pedidos. */
function PedidosPagados({ lista }: { lista: PedidoCuenta[] }) {
  const [abierto, setAbierto] = useState(false);
  const [cuantos, setCuantos] = useState(50);
  return (
    <section>
      <button onClick={() => setAbierto((v) => !v)} aria-expanded={abierto} className="flex min-h-[52px] w-full items-center justify-between rounded-2xl border border-border-table bg-background-primary-default px-5 py-4 text-left text-base font-semibold text-text-secondary shadow-sm">
        {abierto ? "Ocultar pedidos pagados" : `Ver pedidos pagados (${lista.length})`}
        <IconChevronDown size={18} className={`text-text-secondary transition-transform ${abierto ? "rotate-180" : ""}`} />
      </button>
      {abierto && (
        <>
          <ul className="mt-3 space-y-3">{lista.slice(0, cuantos).map((p) => <Pedido key={p.id} p={p} />)}</ul>
          {lista.length > cuantos && (
            <Button onClick={() => setCuantos((n) => n + 50)} variant="secondary" size="large" type="submit" className="mt-3 w-full">Ver más</Button>
          )}
        </>
      )}
    </section>
  );
}

const CAMPO_OSCURO = "w-full rounded-2xl bg-white/10 px-5 py-3 text-base font-semibold text-white outline-none placeholder:text-white/50 focus:ring-2 focus:ring-accent-500/40";

function EditarDatos({ ficha, listo }: { ficha: Ficha; listo: () => void }) {
  const inicial = { nombre: ficha.nombre, telefono: ficha.telefono ?? "", cuit: ficha.cuit ?? "", nacimiento: ficha.nacimiento ?? "" };
  const [datos, setDatos] = useState(inicial);
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setError("");
    // Solo lo que cambió: un teléfono viejo mal cargado no impide corregir el nombre.
    const cambios = Object.fromEntries(Object.entries(datos).filter(([k, v]) => v !== inicial[k as keyof typeof inicial]));
    try {
      await pedir("/api/clientes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: ficha.id, ...cambios }),
      });
      toast.success("Datos guardados");
      listo();
    } catch (err) {
      setError((err as Error).message);
      setGuardando(false);
    }
  }

  const campo = (clave: keyof typeof inicial, etiqueta: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold text-white/80">{etiqueta}</span>
      <input value={datos[clave]} onChange={(e) => setDatos({ ...datos, [clave]: e.target.value })} className={CAMPO_OSCURO} {...extra} />
    </label>
  );

  return (
    <form onSubmit={guardar} className="mt-5 space-y-3">
      {campo("nombre", "Nombre completo")}
      {campo("telefono", "Teléfono (sin 0 ni 15)", { type: "tel", inputMode: "tel", placeholder: "223 615 1152" })}
      {campo("cuit", "CUIT (opcional)", { inputMode: "numeric" })}
      {campo("nacimiento", "Fecha de nacimiento (opcional)", { type: "date" })}
      {error && <p className="text-base font-semibold text-red-300">{error}</p>}
      <Button disabled={guardando} variant="primary" size="large" type="submit" className="w-full">
        {guardando ? <IconLoader2 size={18} className="animate-spin" /> : "Guardar cambios"}
      </Button>
    </form>
  );
}

function ComoCliente({ ficha, cerrar }: { ficha: Ficha; cerrar: () => void }) {
  const [cuenta, setCuenta] = useState<CuentaCliente | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let vivo = true;
    pedir<CuentaCliente>(`/api/clientes/vista?clientId=${encodeURIComponent(ficha.id)}`)
      .then((c) => vivo && setCuenta(c))
      .catch((e: Error) => vivo && setError(e.message));
    return () => { vivo = false; };
  }, [ficha.id]);

  return (
    <div role="dialog" aria-modal="true" aria-label="Vista del cliente" className="bloom-ui fixed inset-0 z-[100] overflow-y-auto">
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-accent-700 px-4 py-3 text-white">
        <p className="min-w-0 text-base font-semibold">Así lo ve {ficha.nombre} (solo lectura)</p>
        <button onClick={cerrar} className="min-h-[44px] shrink-0 rounded-xl border border-white/60 px-4 text-base font-semibold">Cerrar</button>
      </div>
      <div className="mx-auto max-w-2xl space-y-3 px-4 py-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-text-primary">Mi cuenta</h1>
          <p className="text-sm font-medium text-text-secondary">Hola, {ficha.nombre}</p>
        </div>
        {error ? <p className="text-base font-semibold text-red-800">{error}</p>
          : cuenta ? <VistaCuenta cuenta={cuenta} activo={cuenta.activo} pago={<p className="mt-1 text-base font-medium text-text-secondary">Se puede pagar en el local. Pago online: próximamente.</p>} />
          : <IconLoader2 className="mx-auto my-12 animate-spin text-text-primary" size={36} />}
      </div>
    </div>
  );
}

function RegistrarPago({ ficha, listo }: { ficha: Ficha; listo: () => void }) {
  const [monto, setMonto] = useState("");
  const [metodo, setMetodo] = useState("CASH");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const referencia = useRef(crypto.randomUUID()); // el mismo pago nunca se registra dos veces

  // "1.500" y "1500,50" en formato argentino.
  const valor = Number(monto.replace(/\./g, "").replace(",", "."));
  const valido = monto.trim() !== "" && Number.isFinite(valor) && valor > 0 && valor <= ficha.saldo;

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (!valido) {
      setError(`Escribí un importe entre $1 y ${formatARS(ficha.saldo)}.`);
      return;
    }
    setGuardando(true);
    setError("");
    try {
      await pedir("/api/clientes/pay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: ficha.id, amount: valor, method: metodo, reference: referencia.current }),
      });
      toast.success(`Pago de ${formatARS(valor)} registrado`);
      listo();
    } catch (err) {
      setError((err as Error).message);
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-4 rounded-2xl border-2 border-border-table bg-background-secondary-default p-4 shadow-sm sm:p-6">
      <h4 className="flex items-center gap-3 text-lg font-semibold text-text-primary"><IconReceipt size={24} /> Registrar pago</h4>
      <div className="grid grid-cols-3 gap-2">
        {METODOS.map((m) => (
          <button
            key={m.id} type="button" aria-pressed={metodo === m.id} onClick={() => setMetodo(m.id)}
            className={`min-h-[48px] rounded-2xl border-2 px-1 text-sm font-semibold transition-all ${metodo === m.id ? "border-gray-900 bg-accent-700 text-white" : "border-border-table bg-background-primary-default text-text-secondary hover:border-gray-400"}`}
          >
            {m.label}
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <span className="pointer-events-none absolute z-10 left-5 top-1/2 -translate-y-1/2 font-semibold text-text-secondary">$</span>
          <InputBase
            inputMode="decimal" aria-label="Importe" value={monto}
            onChange={(e) => { setMonto(e.target.value.replace(/[^\d.,]/g, "")); setError(""); }}
            size="large" fieldClassName="w-full pl-10"
          />
        </div>
        <Button disabled={guardando} variant="primary" size="large" type="submit">
          {guardando ? <IconLoader2 className="animate-spin" size={18} /> : <><IconCircleCheck size={18} /> Confirmar pago</>}
        </Button>
      </div>
      <button type="button" onClick={() => { setMonto(String(ficha.saldo).replace(".", ",")); setError(""); }} className="min-h-11 text-base font-semibold text-text-secondary underline">
        Paga todo: {formatARS(ficha.saldo)}
      </button>
      {error && <p className="rounded-2xl bg-red-50 p-3 text-base font-semibold text-red-700">{error}</p>}
    </form>
  );
}

function AltaCliente({ cerrar, creado }: { cerrar: () => void; creado: (id: string) => void }) {
  const [datos, setDatos] = useState({ full_name: "", phone: "", cuit: "", address: "" });
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  useEscape(cerrar);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setError("");
    try {
      const { id } = await pedir<{ id: string }>("/api/auth/register-phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(datos),
      });
      creado(id);
    } catch (err) {
      const m = (err as Error).message;
      setError(m === "already_exists" ? "Ya existe un cliente con ese teléfono." : m);
      setGuardando(false);
    }
  }

  const campo = (clave: keyof typeof datos, placeholder: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <InputBase
      value={datos[clave]} onChange={(e) => setDatos({ ...datos, [clave]: e.target.value })}
      placeholder={placeholder} aria-label={placeholder} {...extra}
      size="large" fieldClassName="w-full"
    />
  );

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-3 sm:p-6">
      <div onClick={cerrar} className="absolute inset-0 bg-black/60 " />
      <form onSubmit={guardar} role="dialog" aria-modal="true" aria-label="Nuevo Cliente" className="relative flex max-h-[92dvh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-2xl bg-background-primary-default p-5 shadow-dropdown sm:rounded-2xl sm:p-10">
        <div className="flex items-center justify-between">
          <h3 className="text-2xl font-semibold">Nuevo Cliente</h3>
          <button type="button" onClick={cerrar} aria-label="Cerrar" className="grid h-11 w-11 place-items-center rounded-full hover:bg-background-secondary-default"><IconX size={20} /></button>
        </div>
        {campo("full_name", "Nombre completo *", { required: true, autoFocus: true })}
        {campo("phone", "Teléfono * (ej. 223 615 1152)", { required: true, type: "tel" })}
        {campo("cuit", "CUIT (opcional)")}
        {campo("address", "Dirección (opcional)")}
        {error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-base font-semibold text-red-600">{error}</p>}
        <div className="mt-2 flex gap-3">
          <Button type="button" onClick={cerrar} variant="secondary" size="large" className="flex-1">Cancelar</Button>
          <Button disabled={guardando} variant="primary" size="large" type="submit" className="flex-[2]">
            {guardando ? <IconLoader2 size={18} className="animate-spin" /> : <IconUserPlus size={18} />}
            Crear Cliente
          </Button>
        </div>
      </form>
    </div>
  );
}
