"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconArrowLeft, IconPhone, IconSearch, IconUserPlus } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Card, CardTitle, List, Row } from "@/components/ui/card";
import { Choice } from "@/components/ui/choice";
import { Alert, EmptyState, Loading } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { Badge, EstadoCobroChip } from "@/components/ui/status";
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
      <section className="rounded-card bg-brand p-5 text-cream">
        <h1 className="font-sans text-lg font-semibold">Total adeudado</h1>
        <p className="font-display text-4xl font-bold tabular-nums">{clientes ? formatARS(deudores.reduce((t, c) => t + c.saldo, 0)) : "…"}</p>
        {clientes && <p className="text-lg">{deudores.length === 1 ? "Debe 1 cliente" : `Deben ${deudores.length} clientes`}</p>}
      </section>

      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Buscar por nombre o teléfono</span>
          <IconSearch className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" size={24} />
          <Input type="search" className="pl-12" placeholder="Nombre o teléfono" value={busqueda} onChange={(e) => { setBusqueda(e.target.value); setLimite(60); }} />
        </label>
        <Button variant="outline" onClick={() => setAlta(true)}><IconUserPlus size={24} /> Nuevo cliente</Button>
      </div>

      {error && <Alert tone="bad" action={<Button size="sm" variant="outline" onClick={() => void cargar()}>Reintentar</Button>}>{error}</Alert>}
      {!clientes && !error && <Loading label="Cargando clientes…" />}
      {clientes && visibles.length === 0 && <EmptyState icon={<IconSearch size={30} />} title="No encontramos clientes" description="Probá con otro nombre o teléfono." />}

      {visibles.length > 0 && (
        <List>
          {visibles.slice(0, limite).map((c) => (
            <li key={c.id}>
              <button onClick={() => setAbierto(c.id)} className="flex min-h-20 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-sunken">
                <span className="min-w-0">
                  <span className="block break-words text-lg font-bold leading-tight">{c.nombre}</span>
                  {c.telefono && <span className="block text-base text-ink-soft">{formatPhone(c.telefono)}</span>}
                </span>
                {c.saldo > 0
                  ? <span className="shrink-0 text-xl font-bold tabular-nums text-bad">{formatARS(c.saldo)}</span>
                  : <Badge tone="ok">{c.saldo < 0 ? `${formatARS(-c.saldo)} a favor` : "Al día"}</Badge>}
              </button>
            </li>
          ))}
        </List>
      )}
      {visibles.length > limite && (
        <Button block variant="soft" onClick={() => setLimite((n) => n + 100)}>Ver más ({visibles.length - limite})</Button>
      )}

      <Sheet open={alta} onClose={() => setAlta(false)} title="Nuevo cliente">
        <AltaCliente creado={(id) => { setAlta(false); setAbierto(id); }} />
      </Sheet>
    </div>
  );
}

function Pedido({ p }: { p: PedidoCuenta }) {
  return (
    <li className="space-y-2 p-4">
      <div className="flex items-center justify-between gap-3">
        <EstadoCobroChip estado={p.estado_pago} />
        <span className="text-xl font-bold tabular-nums">{formatARS(p.total)}</span>
      </div>
      {p.estado_pago === "parcial" && <p className="text-lg font-bold text-warn">Faltan {formatARS(p.falta)}</p>}
      {p.items.length > 0 && <p className="break-words text-lg">{p.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}</p>}
      <p className="text-base text-ink-soft">{fecha(p.created_at)}</p>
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
  useEscape(() => { if (!pagando) volver(); }); // el modal cierra solo con Escape

  const de = (estado: PedidoCuenta["estado_pago"]) => (f?.pedidos ?? []).filter((p) => p.estado_pago === estado);
  const grupos = [
    { titulo: "Impagos", lista: de("impago") },
    { titulo: "Pago parcial", lista: de("parcial") },
  ];
  const pagados = de("pagado").reverse();

  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" className="-ml-3" onClick={volver}><IconArrowLeft size={24} /> Clientes</Button>
      {error && <Alert tone="bad" action={<Button size="sm" variant="outline" onClick={() => void cargar()}>Reintentar</Button>}>{error}</Alert>}
      {!f && !error && <Loading label="Abriendo la ficha…" />}

      {f && (
        <>
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h1 className="min-w-0 break-words text-2xl font-bold">{f.nombre}</h1>
              {f.telefono && <Button asChild size="sm" variant="soft"><a href={`tel:${f.telefono}`}><IconPhone size={22} /> {formatPhone(f.telefono)}</a></Button>}
            </div>
            <p className="mt-2 text-lg font-semibold text-ink-soft">{f.saldo > 0 ? "Debe" : f.saldo < 0 ? "Tiene a favor" : "Está al día"}</p>
            <p className={`font-display text-5xl font-bold tabular-nums ${f.saldo > 0 ? "text-bad" : "text-ok"}`}>{formatARS(Math.abs(f.saldo))}</p>
            {f.saldo > 0 && <Button block size="lg" className="mt-4" onClick={() => setPagando(true)}>Registrar pago</Button>}
          </Card>

          {f.diferencia !== 0 && (
            <Alert>
              El saldo guardado no coincide con los pedidos y los pagos: hay {formatARS(Math.abs(f.diferencia))}{" "}
              {f.diferencia > 0 ? "de deuda sin detalle" : "descontados sin un pago registrado"}.
            </Alert>
          )}

          {grupos.map(({ titulo, lista }) => lista.length > 0 && (
            <section key={titulo}>
              <h2 className="mb-2 text-xl font-bold">{titulo} ({lista.length})</h2>
              <List>{lista.map((p) => <Pedido key={p.id} p={p} />)}</List>
            </section>
          ))}

          {pagados.length > 0 && (
            <details className="overflow-hidden rounded-card border border-line bg-surface">
              <summary className="min-h-14 cursor-pointer px-4 text-xl font-bold leading-[3.5rem]">Pagados ({pagados.length})</summary>
              <ul className="divide-y divide-line border-t border-line">{pagados.map((p) => <Pedido key={p.id} p={p} />)}</ul>
            </details>
          )}

          <Card>
            <CardTitle>Pagos recibidos</CardTitle>
            {f.abonos.length === 0 ? (
              <p className="mt-2 text-lg text-ink-soft">Todavía no hay pagos.</p>
            ) : (
              <div className="mt-2">
                {f.abonos.map((a) => (
                  <Row key={a.id} label={`${fecha(a.created_at)}, ${NOMBRE_METODO[a.payment_method ?? ""] ?? "Otro"}`}>{formatARS(a.total)}</Row>
                ))}
              </div>
            )}
          </Card>

          <Sheet open={pagando} onClose={() => setPagando(false)} title="Registrar pago">
            <RegistrarPago ficha={f} listo={() => { setPagando(false); void cargar(); }} />
          </Sheet>
        </>
      )}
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
    <form onSubmit={guardar} className="space-y-4">
      <p className="text-lg">{ficha.nombre} debe <b className="tabular-nums text-bad">{formatARS(ficha.saldo)}</b></p>
      <Field label="Importe" error={error}>
        <Input autoFocus inputMode="decimal" className="text-2xl" aria-invalid={Boolean(error)} value={monto} onChange={(e) => { setMonto(e.target.value.replace(/[^\d.,]/g, "")); setError(""); }} />
      </Field>
      <Button block variant="outline" onClick={() => { setMonto(String(ficha.saldo).replace(".", ",")); setError(""); }}>Paga todo: {formatARS(ficha.saldo)}</Button>
      <Choice label="Medio de pago" options={METODOS} value={metodo} onChange={setMetodo} />
      <Button type="submit" block size="lg" loading={guardando}>{valido ? `Registrar ${formatARS(valor)}` : "Registrar pago"}</Button>
    </form>
  );
}

function AltaCliente({ creado }: { creado: (id: string) => void }) {
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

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
    <form onSubmit={guardar} className="space-y-4">
      <Field label="Nombre"><Input autoFocus required value={nombre} onChange={(e) => setNombre(e.target.value)} /></Field>
      <Field label="Teléfono" error={error}><Input required type="tel" inputMode="tel" placeholder="223 615 1152" value={telefono} onChange={(e) => setTelefono(e.target.value)} /></Field>
      <Button type="submit" block size="lg" loading={guardando}>Guardar cliente</Button>
    </form>
  );
}
