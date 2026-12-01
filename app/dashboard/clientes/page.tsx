"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconArrowLeft, IconLoader2, IconSearch, IconUserPlus } from "@tabler/icons-react";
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
const NOMBRE_METODO: Record<string, string> = {
  CASH: "Efectivo", MERCADO_PAGO: "Mercado Pago", SANTANDER_RIO: "Santander", BANK_TRANSFER: "Transferencia", CARD: "Tarjeta", GETNET: "Getnet",
};
const ESTILO = {
  impago: { caja: "border-red-300 bg-red-50", texto: "text-red-800", label: "Impago" },
  parcial: { caja: "border-amber-300 bg-amber-50", texto: "text-amber-900", label: "Pago parcial" },
  pagado: { caja: "border-emerald-300 bg-emerald-50", texto: "text-emerald-800", label: "Pagado" },
} as const;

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
  const [limite, setLimite] = useState(60);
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
    return (clientes ?? [])
      .filter((c) => !texto || sinTildes(c.nombre).includes(texto) ||
        (digitos.length >= 3 && (c.telefono ?? "").replace(/\D/g, "").includes(digitos)))
      .sort((a, b) => Math.max(0, b.saldo) - Math.max(0, a.saldo) || a.nombre.localeCompare(b.nombre, "es"));
  }, [clientes, busqueda]);

  const deudores = (clientes ?? []).filter((c) => c.saldo > 0);

  if (abierto) return <FichaCliente id={abierto} volver={() => { setAbierto(null); void cargar(); }} />;

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-[#1a3028] p-5 text-white">
        <p className="text-lg font-bold">Total adeudado</p>
        <p className="text-4xl font-black">{clientes ? formatARS(deudores.reduce((s, c) => s + c.saldo, 0)) : "…"}</p>
        <p className="text-base font-semibold">{deudores.length} clientes deben</p>
      </section>

      <div className="flex gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Buscar por nombre o teléfono</span>
          <IconSearch className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-500" size={24} />
          <input
            type="search"
            value={busqueda}
            onChange={(e) => { setBusqueda(e.target.value); setLimite(60); }}
            placeholder="Nombre o teléfono"
            className="min-h-[56px] w-full rounded-2xl border-2 border-neutral-300 bg-white pl-12 pr-3 text-lg font-semibold outline-none focus:border-[#1a3028]"
          />
        </label>
        <button onClick={() => setAlta(true)} aria-label="Nuevo cliente" className="grid min-h-[56px] w-14 shrink-0 place-items-center rounded-2xl bg-[#2d4a3e] text-white">
          <IconUserPlus size={26} />
        </button>
      </div>

      {error && (
        <p className="rounded-2xl bg-red-100 p-4 text-base font-bold text-red-800">
          {error} <button onClick={() => void cargar()} className="min-h-[44px] underline">Reintentar</button>
        </p>
      )}
      {!clientes && !error && <IconLoader2 className="mx-auto my-12 animate-spin text-neutral-500" size={36} />}
      {clientes && visibles.length === 0 && <p className="py-8 text-center text-lg font-bold text-neutral-600">No encontramos clientes.</p>}

      <ul className="space-y-2">
        {visibles.slice(0, limite).map((c) => (
          <li key={c.id}>
            <button onClick={() => setAbierto(c.id)} className="flex min-h-[72px] w-full items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 text-left">
              <span className="min-w-0">
                <span className="block break-words text-lg font-black text-neutral-950">{c.nombre}</span>
                {c.telefono && <span className="block text-base font-semibold text-neutral-600">{formatPhone(c.telefono)}</span>}
              </span>
              <span className={`shrink-0 text-right text-lg font-black ${c.saldo > 0 ? "text-red-700" : "text-emerald-700"}`}>
                {c.saldo > 0 ? formatARS(c.saldo) : c.saldo < 0 ? `${formatARS(-c.saldo)} a favor` : "Al día"}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {visibles.length > limite && (
        <button onClick={() => setLimite((n) => n + 100)} className="min-h-[56px] w-full rounded-2xl border-2 border-neutral-300 bg-white text-lg font-black text-neutral-800">
          Ver más ({visibles.length - limite})
        </button>
      )}

      {alta && <AltaCliente cerrar={() => setAlta(false)} creado={(id) => { setAlta(false); setAbierto(id); }} />}
    </div>
  );
}

function Pedido({ p }: { p: PedidoCuenta }) {
  const e = ESTILO[p.estado_pago];
  return (
    <li className={`rounded-2xl border-2 p-4 ${e.caja}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className={`text-lg font-black ${e.texto}`}>{e.label}</p>
          <p className="text-base font-semibold text-neutral-700">{fecha(p.created_at)}</p>
        </div>
        <div className="text-right">
          <p className="text-lg font-black text-neutral-950">{formatARS(p.total)}</p>
          {p.estado_pago === "parcial" && <p className={`text-base font-black ${e.texto}`}>Faltan {formatARS(p.falta)}</p>}
        </div>
      </div>
      {p.items.length > 0 && <p className="mt-1 text-base text-neutral-800">{p.items.map((i) => `${i.quantity} × ${i.name}`).join(" · ")}</p>}
    </li>
  );
}

function FichaCliente({ id, volver }: { id: string; volver: () => void }) {
  const [f, setF] = useState<Ficha | null>(null);
  const [error, setError] = useState("");
  const [pagando, setPagando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setF(await pedir<Ficha>(`/api/clientes?clientId=${encodeURIComponent(id)}`));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);
  useEffect(() => { void cargar(); }, [cargar]);
  useEscape(() => (pagando ? setPagando(false) : volver()));

  const de = (estado: PedidoCuenta["estado_pago"]) => (f?.pedidos ?? []).filter((p) => p.estado_pago === estado);
  const grupos = [
    { titulo: "Impagos", lista: de("impago") },
    { titulo: "Pago parcial", lista: de("parcial") },
  ];
  const pagados = de("pagado").reverse();

  return (
    <div className="space-y-4">
      <button onClick={volver} className="inline-flex min-h-[48px] items-center gap-2 text-lg font-bold text-[#1a3028]">
        <IconArrowLeft size={24} /> Clientes
      </button>
      {error && (
        <p className="rounded-2xl bg-red-100 p-4 text-base font-bold text-red-800">
          {error} <button onClick={() => void cargar()} className="min-h-[44px] underline">Reintentar</button>
        </p>
      )}
      {!f && !error && <IconLoader2 className="mx-auto my-12 animate-spin text-neutral-500" size={36} />}

      {f && (
        <>
          <section className="rounded-3xl bg-white p-5">
            <h1 className="break-words text-xl font-black text-neutral-950">{f.nombre}</h1>
            {f.telefono && <a href={`tel:${f.telefono}`} className="text-base font-bold text-[#2d4a3e] underline">{formatPhone(f.telefono)}</a>}
            <p className={`mt-2 text-5xl font-black ${f.saldo > 0 ? "text-red-700" : "text-emerald-700"}`}>{formatARS(Math.abs(f.saldo))}</p>
            <p className="text-lg font-bold text-neutral-700">{f.saldo > 0 ? "Debe" : f.saldo < 0 ? "A favor del cliente" : "Está al día"}</p>
            {f.saldo > 0 && (
              <button onClick={() => setPagando(true)} className="mt-4 min-h-[64px] w-full rounded-2xl bg-emerald-700 text-xl font-black text-white">
                Registrar pago
              </button>
            )}
          </section>

          {f.diferencia !== 0 && (
            <p className="rounded-2xl border-2 border-neutral-400 bg-white p-4 text-base font-semibold text-neutral-800">
              El saldo guardado no coincide con los pedidos y los pagos: hay {formatARS(Math.abs(f.diferencia))}{" "}
              {f.diferencia > 0 ? "de deuda sin detalle" : "descontados sin un pago registrado"}.
            </p>
          )}

          {grupos.map(({ titulo, lista }) => lista.length > 0 && (
            <section key={titulo}>
              <h2 className="mb-2 text-xl font-black text-neutral-950">{titulo} ({lista.length})</h2>
              <ul className="space-y-2">{lista.map((p) => <Pedido key={p.id} p={p} />)}</ul>
            </section>
          ))}

          {pagados.length > 0 && (
            <details className="rounded-2xl bg-white p-4">
              <summary className="min-h-[44px] cursor-pointer text-xl font-black leading-[44px] text-emerald-800">Pagados ({pagados.length})</summary>
              <ul className="mt-2 space-y-2">{pagados.map((p) => <Pedido key={p.id} p={p} />)}</ul>
            </details>
          )}

          <section className="rounded-2xl bg-white p-4">
            <h2 className="text-xl font-black text-neutral-950">Pagos recibidos</h2>
            {f.abonos.length === 0 ? (
              <p className="mt-2 text-base font-semibold text-neutral-600">Todavía no hay pagos.</p>
            ) : (
              <ul className="divide-y divide-neutral-200">
                {f.abonos.map((a) => (
                  <li key={a.id} className="flex justify-between gap-3 py-3 text-lg">
                    <span className="font-semibold text-neutral-700">
                      {fecha(a.created_at)} · {NOMBRE_METODO[a.payment_method ?? ""] ?? "Otro"}
                    </span>
                    <span className="font-black text-emerald-700">{formatARS(a.total)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {pagando && <RegistrarPago ficha={f} cerrar={() => setPagando(false)} listo={() => { setPagando(false); void cargar(); }} />}
        </>
      )}
    </div>
  );
}

function Hoja({ titulo, cerrar, children }: { titulo: string; cerrar: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 sm:items-center" onClick={cerrar}>
      <div role="dialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()} className="max-h-[95dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl">
        <h2 className="mb-4 text-2xl font-black text-neutral-950">{titulo}</h2>
        {children}
        <button type="button" onClick={cerrar} className="mt-2 min-h-[52px] w-full text-lg font-bold text-neutral-700">Cerrar</button>
      </div>
    </div>
  );
}

const CAMPO = "min-h-[60px] w-full rounded-2xl border-2 border-neutral-300 px-4 text-xl font-bold outline-none focus:border-[#1a3028]";

function RegistrarPago({ ficha, cerrar, listo }: { ficha: Ficha; cerrar: () => void; listo: () => void }) {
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
    <Hoja titulo="Registrar pago" cerrar={cerrar}>
      <form onSubmit={guardar} className="space-y-4">
        <p className="text-lg font-semibold text-neutral-700">{ficha.nombre} debe <b className="text-red-700">{formatARS(ficha.saldo)}</b></p>
        <label className="block">
          <span className="mb-1 block text-lg font-bold">Importe</span>
          <input autoFocus inputMode="decimal" value={monto} onChange={(e) => { setMonto(e.target.value.replace(/[^\d.,]/g, "")); setError(""); }} className={CAMPO} />
        </label>
        <button type="button" onClick={() => { setMonto(String(ficha.saldo).replace(".", ",")); setError(""); }} className="min-h-[52px] w-full rounded-2xl border-2 border-[#2d4a3e] text-lg font-black text-[#2d4a3e]">
          Paga todo: {formatARS(ficha.saldo)}
        </button>
        <div className="grid grid-cols-3 gap-2">
          {METODOS.map((m) => (
            <button key={m.id} type="button" aria-pressed={metodo === m.id} onClick={() => setMetodo(m.id)} className={`min-h-[60px] rounded-2xl px-1 text-base font-black ${metodo === m.id ? "bg-[#2d4a3e] text-white" : "bg-neutral-100 text-neutral-800"}`}>
              {m.label}
            </button>
          ))}
        </div>
        {error && <p className="rounded-2xl bg-red-100 p-3 text-base font-bold text-red-800">{error}</p>}
        <button disabled={guardando} className="flex min-h-[64px] w-full items-center justify-center rounded-2xl bg-emerald-700 text-xl font-black text-white disabled:opacity-60">
          {guardando ? <IconLoader2 className="animate-spin" /> : valido ? `Registrar ${formatARS(valor)}` : "Registrar pago"}
        </button>
      </form>
    </Hoja>
  );
}

function AltaCliente({ cerrar, creado }: { cerrar: () => void; creado: (id: string) => void }) {
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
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
        body: JSON.stringify({ full_name: nombre, phone: telefono }),
      });
      creado(id);
    } catch (err) {
      const m = (err as Error).message;
      setError(m === "already_exists" ? "Ya hay un cliente con ese teléfono." : m);
      setGuardando(false);
    }
  }

  return (
    <Hoja titulo="Nuevo cliente" cerrar={cerrar}>
      <form onSubmit={guardar} className="space-y-4">
        <label className="block">
          <span className="mb-1 block text-lg font-bold">Nombre</span>
          <input autoFocus required value={nombre} onChange={(e) => setNombre(e.target.value)} className={CAMPO} />
        </label>
        <label className="block">
          <span className="mb-1 block text-lg font-bold">Teléfono</span>
          <input required type="tel" inputMode="tel" placeholder="223 615 1152" value={telefono} onChange={(e) => setTelefono(e.target.value)} className={CAMPO} />
        </label>
        {error && <p className="rounded-2xl bg-red-100 p-3 text-base font-bold text-red-800">{error}</p>}
        <button disabled={guardando} className="flex min-h-[64px] w-full items-center justify-center rounded-2xl bg-[#2d4a3e] text-xl font-black text-white disabled:opacity-60">
          {guardando ? <IconLoader2 className="animate-spin" /> : "Guardar"}
        </button>
      </form>
    </Hoja>
  );
}
