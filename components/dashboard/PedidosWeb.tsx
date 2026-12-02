"use client";

import { Button } from "@/components/base/buttons/button";
import { etiquetaPedido, numeroPedido } from "@/lib/orders/etiqueta";
import { enVivo } from "@/lib/supabase/en-vivo";
import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { IconBellRinging, IconLoader2, IconShoppingBag, IconVolumeOff } from "@tabler/icons-react";
import { toast } from "sonner";
import { soundAlerts } from "@/lib/audio/sound-alerts";
import { formatARS } from "@/lib/format";
import { ESTADO_LABEL, esActivo, esDelivery, normalizarEstado, siguientePaso, type EstadoPedido } from "@/lib/orders/estados";
import { createClient } from "@/lib/supabase/client";

export type PedidoWeb = {
  id: string;
  numero_dia: number | null;
  origen: string | null;
  status: string;
  total: number;
  items: any[];
  created_at: string;
  customer_name: string | null;
  customer_phone: string | null;
  delivery_type: string | null;
  delivery_info: string | null;
  payment_notes: string | null;
  table_id: number | null;
  customer_id: string | null;
  payment_method: string | null;
  paid: boolean;
  es_cc: boolean;
  es_comanda: boolean;
};

type Ctx = {
  pedidos: PedidoWeb[];
  sinCobrar: PedidoWeb[];
  esperandoPago: PedidoWeb[];
  sinTomar: PedidoWeb[];
  cargando: boolean;
  error: boolean;
  ocupado: string | null;
  cambiar: (p: PedidoWeb, estado: EstadoPedido) => Promise<void>;
  cobrar: (p: PedidoWeb, cambio: { payment_method?: string; cuenta_corriente?: boolean }) => Promise<void>;
};

const PedidosWebContext = createContext<Ctx | null>(null);
export function usePedidosWeb() {
  const ctx = useContext(PedidosWebContext);
  if (!ctx) throw new Error("Falta PedidosWebProvider");
  return ctx;
}

const COLS =
  "id, numero_dia, origen, status, total, items, created_at, customer_name, customer_phone, delivery_type, delivery_info, payment_notes, table_id, customer_id, payment_method, paid, es_cc, es_comanda";

/** Única fuente de pedidos web del panel: Realtime + control cada 10 s. La alarma suena hasta que se toman todos. */
export function PedidosWebProvider({ children }: { children: React.ReactNode }) {
  const [supabase] = useState(() => createClient());
  const [activos, setActivos] = useState<PedidoWeb[]>([]);
  const [sinCobrar, setSinCobrar] = useState<PedidoWeb[]>([]);
  const [esperandoPago, setEsperandoPago] = useState<PedidoWeb[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const vistos = useRef<string>("");

  const cargar = useCallback(async () => {
    const base = () => supabase.from("orders").select(COLS).eq("origen", "web");
    const [a, b, c] = await Promise.all([
      base().in("status", ["recibido", "tomado", "en_preparacion", "listo", "en_camino"]).order("created_at").limit(200),
      base().eq("status", "entregado").eq("paid", false).eq("es_cc", false).eq("es_comanda", false).order("created_at").limit(100),
      base().eq("status", "pending_payment").order("created_at", { ascending: false }).limit(30),
    ]);
    setCargando(false);
    setError(Boolean(a.error || b.error || c.error || c.error));
    if (a.error || b.error || c.error || c.error) return;
    const firma = JSON.stringify([a.data, b.data, c.data]);
    if (firma === vistos.current) return;
    vistos.current = firma;
    setActivos(a.data as PedidoWeb[]);
    setSinCobrar(b.data as PedidoWeb[]);
    setEsperandoPago(c.data as PedidoWeb[]);
    window.dispatchEvent(new CustomEvent("bloom-refresh-tables"));
  }, [supabase]);

  useEffect(() => {
    void cargar();
    const cerrar = enVivo(supabase, () => supabase
      .channel("pedidos-web-panel")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: "origen=eq.web" }, () => void cargar())
      .subscribe());
    const t = setInterval(() => void cargar(), 15_000);
    const alVolver = () => document.visibilityState === "visible" && void cargar();
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", alVolver);
      cerrar();
    };
  }, [supabase, cargar]);

  const sinTomar = useMemo(() => activos.filter((p) => normalizarEstado(p.status) === "recibido"), [activos]);
  const haySinTomar = sinTomar.length > 0;

  useEffect(() => {
    if (!haySinTomar) return;
    const sonar = () => {
      soundAlerts.playOrderAlert();
      try { navigator.vibrate?.([300, 150, 300]); } catch {}
    };
    sonar();
    const t = setInterval(sonar, 5_000);
    return () => clearInterval(t);
  }, [haySinTomar]);

  const cambiar = useCallback(
    async (p: PedidoWeb, estado: EstadoPedido) => {
      setOcupado(p.id);
      vistos.current = "";
      setActivos((lista) => lista.map((x) => (x.id === p.id ? { ...x, status: estado } : x)).filter((x) => esActivo(x.status)));
      try {
        const res = await fetch("/api/orders/estado", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId: p.id, estado }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) toast.error(json.error ?? "No se pudo cambiar el estado.");
      } catch {
        toast.error("Sin conexión. Probá de nuevo.");
      } finally {
        await cargar().catch(() => {});
        setOcupado(null);
      }
    },
    [cargar],
  );

  const cobrar = useCallback(
    async (p: PedidoWeb, cambio: { payment_method?: string; cuenta_corriente?: boolean }) => {
      setOcupado(p.id);
      vistos.current = "";
      try {
        const res = await fetch("/api/orders/paid", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId: p.id, ...(cambio.cuenta_corriente ? { cuenta_corriente: true } : { paid: true, payment_method: cambio.payment_method }) }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) toast.error(json.error ?? "No se pudo registrar el cobro.");
        else toast.success(cambio.cuenta_corriente ? "Cargado a la cuenta corriente" : "Cobrado");
      } catch {
        toast.error("Sin conexión. Probá de nuevo.");
      } finally {
        await cargar().catch(() => {});
        setOcupado(null);
      }
    },
    [cargar],
  );

  // Nuevos primero; después, por orden de llegada.
  const pedidos = useMemo(
    () => [...sinTomar, ...activos.filter((p) => normalizarEstado(p.status) !== "recibido")],
    [activos, sinTomar],
  );

  const valor = useMemo(
    () => ({ pedidos, sinCobrar, esperandoPago, sinTomar, cargando, error, ocupado, cambiar, cobrar }),
    [pedidos, sinCobrar, esperandoPago, sinTomar, cargando, error, ocupado, cambiar, cobrar],
  );

  return (
    <PedidosWebContext.Provider value={valor}>
      {children}
    </PedidosWebContext.Provider>
  );
}

const MEDIO: Record<string, string> = { CASH: "efectivo", CARD: "tarjeta", BANK_TRANSFER: "transferencia", MERCADO_PAGO: "Mercado Pago", SANTANDER_RIO: "Santander", GETNET: "Getnet" };

/** Estado del pago en palabras: va aparte del estado del pedido. */
export function textoPago(p: PedidoWeb): string {
  if (p.status === "pending_payment") return "Esperando el pago con Mercado Pago";
  if (p.es_comanda) return "Se cobra al cerrar la mesa";
  if (p.es_cc) return "A cuenta corriente";
  if (p.paid) return `Cobrado${MEDIO[p.payment_method ?? ""] ? ` (${MEDIO[p.payment_method ?? ""]})` : ""}`;
  const medio = p.payment_method === "CARD" ? "tarjeta" : "efectivo";
  return `Sin cobrar: paga con ${medio} ${esDelivery(p) ? "al recibir" : p.table_id ? "en la mesa" : "al retirar"}`;
}

export function PedidoWebCard({ pedido: p }: { pedido: PedidoWeb }) {
  const { cambiar, cobrar, ocupado } = usePedidosWeb();
  const [cancelando, setCancelando] = useState(false);
  const [cobrando, setCobrando] = useState(false);
  const esperaPago = p.status === "pending_payment";
  const puedeCobrar = !p.paid && !p.es_cc && !p.es_comanda && !esperaPago && p.status !== "cancelado";
  const estado = normalizarEstado(p.status) as EstadoPedido;
  const paso = p.status === "pending_payment" ? null : siguientePaso(p.status, esDelivery(p));
  const nuevo = estado === "recibido";
  const [fondo, borde, texto] = esDelivery(p)
    ? ["bg-red-500", "border-red-500", "text-red-600"]
    : p.table_id
      ? ["bg-amber-500", "border-amber-500", "text-amber-700"]
      : ["bg-emerald-500", "border-emerald-500", "text-emerald-700"];
  const espera = ocupado === p.id;
  const items = (Array.isArray(p.items) ? p.items : []).filter((i) => !i?.is_meta && i?.id !== "meta-customer");

  return (
    <article data-pedido={p.id} className={`flex flex-col rounded-2xl border-4 bg-background-primary-default p-6 shadow-sm ${nuevo ? borde : "border-border-table"}`}>
      <div className="mb-4 flex items-center gap-3">
        <div className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-white ${fondo}`}>
          <IconShoppingBag size={24} />
        </div>
        <div className="min-w-0">
          <span className={`text-sm font-semibold ${texto}`}>
            {numeroPedido(p)} · {nuevo ? "Nuevo pedido" : esperaPago ? "Sin pagar" : ESTADO_LABEL[estado]}
          </span>
          <h4 className="break-words text-xl font-semibold leading-tight text-text-primary">{etiquetaPedido(p)}</h4>
        </div>
      </div>

      <div className="mb-4 flex items-center justify-between rounded-2xl bg-background-secondary-default p-4">
        <span className="text-sm font-semibold text-text-secondary">
          {new Date(p.created_at).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}
        </span>
        <span className="text-lg font-semibold text-text-primary">{formatARS(p.total)}</span>
      </div>
      <dl className="mb-4 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-base">
        <dt className="font-semibold text-text-secondary">Pedido</dt>
        <dd className="font-semibold text-text-primary">{esperaPago ? "No se prepara hasta que se pague" : ESTADO_LABEL[estado]}</dd>
        <dt className="font-semibold text-text-secondary">Pago</dt>
        <dd className={`font-semibold ${p.paid || p.es_cc ? "text-emerald-700" : "text-text-primary"}`}>{textoPago(p)}</dd>
      </dl>

      <div className="mb-4 flex-1 rounded-2xl border border-border-table p-3">
        <ul className="space-y-3">
          {items.map((i, n) => (
            <li key={n} className="flex items-start gap-3 text-base">
              <span className="shrink-0 rounded-lg bg-background-secondary-default px-2 py-1 font-semibold text-text-primary">{Number(i.quantity) || 1}×</span>
              <div className="min-w-0 flex-1">
                <p className="break-words font-semibold text-text-primary">{i.name}</p>
                {(i.observations || i.notes) && <p className="mt-1 break-words text-sm text-text-secondary">{i.observations || i.notes}</p>}
              </div>
            </li>
          ))}
        </ul>
        {p.delivery_info && <p className="mt-3 text-base font-semibold text-text-secondary">📍 {p.delivery_info}</p>}
        {p.payment_notes && <p className="mt-2 text-base text-text-secondary"><strong>Nota:</strong> {p.payment_notes}</p>}
      </div>
      {p.customer_phone && (
        <a href={`tel:${p.customer_phone}`} className="inline-flex min-h-[44px] items-center text-base font-semibold text-accent-700 underline">
          Llamar: {p.customer_phone}
        </a>
      )}

      {cancelando ? (
        <div className="mt-3 rounded-2xl bg-red-50 p-3">
          <p className="text-lg font-semibold text-red-800">¿Cancelar este pedido?</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button onClick={() => setCancelando(false)} variant="secondary" size="large" type="submit">
              No
            </Button>
            <Button
              disabled={espera}
              onClick={() => void cambiar(p, "cancelado").then(() => setCancelando(false))}
              variant="danger" size="large" type="submit"
            >
              Sí, cancelar
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          {paso && (
            <button
              disabled={espera}
              onClick={() => void cambiar(p, paso.estado)}
              className={`flex min-h-[64px] w-full items-center justify-center rounded-2xl text-lg font-semibold text-white shadow-lg transition-all active:scale-95 disabled:opacity-60 ${nuevo ? fondo : "bg-accent-600"}`}
            >
              {espera ? <IconLoader2 className="animate-spin" /> : paso.boton}
            </button>
          )}
          {cobrando && (
            <div className="rounded-2xl border border-border-table p-3">
              <p className="mb-2 text-base font-semibold text-text-primary">¿Cómo pagó?</p>
              <div className="grid grid-cols-2 gap-2">
                {([["CASH", "Efectivo"], ["CARD", "Tarjeta"], ["BANK_TRANSFER", "Transferencia"], ["MERCADO_PAGO", "Mercado Pago"]] as const).map(([medio, label]) => (
                  <Button key={medio} disabled={espera} onClick={() => void cobrar(p, { payment_method: medio }).then(() => setCobrando(false))} variant="secondary" size="large" type="button">
                    {label}
                  </Button>
                ))}
              </div>
              {p.customer_id && (
                <Button disabled={espera} onClick={() => void cobrar(p, { cuenta_corriente: true }).then(() => setCobrando(false))} variant="secondary" size="large" type="button" className="mt-2 w-full">
                  A cuenta corriente
                </Button>
              )}
              <button type="button" onClick={() => setCobrando(false)} className="mt-1 min-h-[44px] w-full text-base font-semibold text-text-secondary">Volver</button>
            </div>
          )}
          <div className="flex gap-2">
            {puedeCobrar && !cobrando && (
              <Button onClick={() => setCobrando(true)} disabled={espera} variant={estado === "entregado" ? "primary" : "secondary"} size="large" type="button" className="flex-1">
                Marcar cobrado
              </Button>
            )}
            {(paso || esperaPago) && (
              <button onClick={() => setCancelando(true)} className="min-h-[48px] flex-1 rounded-2xl text-base font-semibold text-red-700">
                Cancelar
              </button>
            )}
          </div>
        </div>
      )}
    </article>
  );
}

/**
 * Aviso de pedido nuevo: chico, abajo en el celular y arriba a la derecha en la compu. Suena hasta que alguien toca
 * "Aceptar" (toma el pedido). Si entran varios, se ven dos y un contador.
 */
export function PedidosSinTomar({ oculto = false }: { oculto?: boolean }) {
  const { sinTomar, cambiar, ocupado } = usePedidosWeb();
  const [bloqueado, setBloqueado] = useState(false);

  // El navegador no deja sonar nada hasta el primer toque en la página.
  useEffect(() => {
    const ua = (navigator as any).userActivation;
    if (!ua || ua.hasBeenActive) return;
    setBloqueado(true);
    const listo = () => setBloqueado(false);
    window.addEventListener("pointerdown", listo, { once: true });
    return () => window.removeEventListener("pointerdown", listo);
  }, []);

  if (sinTomar.length === 0 && !bloqueado) return null;
  const visibles = oculto ? [] : sinTomar.slice(0, 2);
  const resto = sinTomar.length - visibles.length;

  return (
    <div
      role="region"
      aria-label="Pedidos nuevos"
      className="pointer-events-none fixed inset-x-3 bottom-20 z-[90] flex flex-col items-stretch gap-2 md:inset-x-auto md:bottom-auto md:right-4 md:top-20 md:w-[360px]"
    >
      {bloqueado && (
        <button
          onClick={() => soundAlerts.playOrderAlert()}
          className="pointer-events-auto flex min-h-11 items-center justify-center gap-2 rounded-xl bg-amber-200 px-3 text-sm font-semibold text-amber-950 shadow-dropdown"
        >
          <IconVolumeOff size={18} /> Tocá acá para activar el sonido
        </button>
      )}
      {visibles.map((p) => (
        <div key={p.id} role="alert" data-aviso={p.id} className="pointer-events-auto rounded-xl border border-red-200 bg-background-primary-default p-3 shadow-dropdown">
          <div className="flex items-center gap-2">
            <IconBellRinging size={20} className="shrink-0 text-red-600" />
            <p className="min-w-0 flex-1 truncate text-base font-semibold text-text-primary">
              {numeroPedido(p)} · {etiquetaPedido(p)}
            </p>
            <span className="shrink-0 text-base font-semibold text-text-primary">{formatARS(p.total)}</span>
          </div>
          <div className="mt-2 grid grid-cols-[1fr_1fr_auto] gap-2">
            <Button disabled={ocupado === p.id} onClick={() => void cambiar(p, "tomado")} variant="primary" size="large" type="button">
              {ocupado === p.id ? <IconLoader2 className="size-5 animate-spin" /> : "Aceptar"}
            </Button>
            <Link href="/dashboard/pedidos" className="flex min-h-12 items-center justify-center rounded-xl border border-border-button-default bg-background-primary-default text-base font-medium text-text-primary shadow-xs">
              Ver
            </Link>
            <button
              type="button"
              disabled={ocupado === p.id}
              onClick={() => { if (window.confirm(`¿Cancelar el pedido ${numeroPedido(p)} de ${etiquetaPedido(p)}?`)) void cambiar(p, "cancelado"); }}
              className="min-h-12 rounded-xl px-2 text-sm font-semibold text-red-700 hover:bg-red-50"
            >
              Cancelar
            </button>
          </div>
        </div>
      ))}
      {resto > 0 && (
        <Link href="/dashboard/pedidos" className="pointer-events-auto flex min-h-11 items-center justify-center rounded-xl bg-red-600 px-3 text-sm font-semibold text-white shadow-dropdown">
          {oculto ? `${sinTomar.length} pedido${sinTomar.length === 1 ? "" : "s"} sin aceptar` : `y ${resto} más sin aceptar`}
        </Link>
      )}
    </div>
  );
}
