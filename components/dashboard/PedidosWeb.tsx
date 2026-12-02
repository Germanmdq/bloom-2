"use client";

import { Button } from "@/components/base/buttons/button";
import { etiquetaPedido, numeroPedido } from "@/lib/orders/etiqueta";
import { enVivo } from "@/lib/supabase/en-vivo";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { irAPestana, pestanaDe } from "@/lib/orders/pestana";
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

  // Pestaña de fondo: el título titila hasta que alguien acepta.
  const primero = sinTomar[0];
  useEffect(() => {
    if (!primero) return;
    const original = document.title.startsWith("🔔") ? "Bloom" : document.title;
    const aviso = `🔔 Pedido nuevo ${numeroPedido(primero)}`.trim();
    let alterna = false;
    document.title = aviso;
    const t = setInterval(() => {
      alterna = !alterna;
      document.title = document.visibilityState === "visible" ? aviso : alterna ? aviso : "Bloom";
    }, 1000);
    return () => { clearInterval(t); document.title = original; };
  }, [primero]);

  // Notificación del sistema (queda en pantalla hasta tocarla) para cada pedido nuevo, si la pestaña no está a la vista.
  const notificados = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    for (const p of sinTomar) {
      if (notificados.current.has(p.id)) continue;
      notificados.current.add(p.id);
      if (Notification.permission !== "granted") continue;
      if (document.visibilityState === "visible" && document.hasFocus()) continue;
      void mostrarNotificacion(p);
    }
  }, [sinTomar]);
  useEffect(() => {
    // Al volver a la pestaña, las notificaciones de pedidos ya vistos se pueden reemitir si siguen sin aceptar.
    const alOcultar = () => {
      if (document.visibilityState !== "hidden" || !("Notification" in window) || Notification.permission !== "granted") return;
      for (const p of sinTomar) void mostrarNotificacion(p);
    };
    document.addEventListener("visibilitychange", alOcultar);
    return () => document.removeEventListener("visibilitychange", alOcultar);
  }, [sinTomar]);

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

/** Título y texto de la notificación del sistema de un pedido nuevo (misma etiqueta que el push: no se duplican). */
export async function mostrarNotificacion(p: PedidoWeb) {
  const titulo = `🔔 Pedido nuevo ${numeroPedido(p)}`.trim();
  const cuerpo = `${etiquetaPedido(p)} · ${formatARS(p.total)}`;
  const url = `/dashboard/tables?pestana=${pestanaDe(p)}`;
  const opciones: NotificationOptions & { renotify?: boolean } = {
    body: cuerpo, tag: `nuevo-${p.id}`, requireInteraction: true, renotify: true,
    icon: "/icons/icon-192x192.png", badge: "/icons/icon-192x192.png", data: { url },
  };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) { await reg.showNotification(titulo, opciones); return; }
  } catch {}
  try {
    const n = new Notification(titulo, opciones);
    n.onclick = () => { window.focus(); n.close(); };
  } catch {}
}

/**
 * Aviso de pedido nuevo: tarjeta mediana en el centro, con fondo oscurecido. No se cierra sola, ni tocando afuera,
 * ni al cambiar de pantalla (vive en el layout del panel). Suena cada 5 s hasta "Aceptar pedido".
 * Si hay varios, muestra el más viejo y "1 de 3 pedidos nuevos".
 */
export function PedidosSinTomar() {
  const { sinTomar, cambiar, ocupado } = usePedidosWeb();
  const router = useRouter();
  const [detalle, setDetalle] = useState(false);
  const [bloqueado, setBloqueado] = useState(false);
  const p = sinTomar[0];

  // El navegador no deja sonar nada hasta el primer toque en la página.
  useEffect(() => {
    const ua = (navigator as any).userActivation;
    if (!ua || ua.hasBeenActive) return;
    setBloqueado(true);
    const listo = () => setBloqueado(false);
    window.addEventListener("pointerdown", listo, { once: true });
    return () => window.removeEventListener("pointerdown", listo);
  }, []);
  useEffect(() => setDetalle(false), [p?.id]);

  if (!p) return null;
  const items = (Array.isArray(p.items) ? p.items : []).filter((i) => !i?.is_meta && i?.id !== "meta-customer");
  const delivery = esDelivery(p);
  const aceptar = async () => {
    const destino = pestanaDe(p);
    await cambiar(p, "tomado");
    irAPestana(destino);
    router.push(`/dashboard/tables?pestana=${destino}`);
  };

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/60 p-3 sm:p-6" data-aviso-fondo>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="aviso-pedido-titulo"
        data-aviso={p.id}
        className="flex max-h-[92dvh] w-full max-w-[480px] flex-col overflow-hidden rounded-2xl bg-background-primary-default shadow-dropdown"
      >
        <div className="flex items-center gap-3 bg-red-600 px-5 py-3 text-white">
          <IconBellRinging size={26} className="shrink-0 animate-pulse" />
          <p className="flex-1 text-lg font-semibold">Pedido nuevo</p>
          {sinTomar.length > 1 && <span className="rounded-full bg-white/20 px-3 py-1 text-sm font-semibold">1 de {sinTomar.length} pedidos nuevos</span>}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <p id="aviso-pedido-titulo" className="text-5xl font-semibold leading-none text-text-primary">{numeroPedido(p) || "Nuevo"}</p>
          <p className="mt-2 text-xl font-semibold text-text-primary">{etiquetaPedido(p)}</p>
          {delivery && p.delivery_info && <p className="mt-1 text-base font-medium text-text-secondary">📍 {p.delivery_info}</p>}
          <ul className="mt-4 space-y-2 border-t border-border-table pt-3">
            {items.map((i, n) => (
              <li key={n} className="flex items-start gap-3 text-lg">
                <span className="shrink-0 rounded-lg bg-background-secondary-default px-2 font-semibold text-text-primary">{Number(i.quantity) || 1}×</span>
                <span className="min-w-0 flex-1 break-words font-medium text-text-primary">
                  {i.name}
                  {detalle && (i.observations || i.notes) && <span className="block text-base text-amber-800">{i.observations || i.notes}</span>}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex items-end justify-between gap-3 border-t border-border-table pt-3">
            <span className="text-base font-semibold text-text-secondary">{textoPago(p)}</span>
            <span className="text-2xl font-semibold text-text-primary">{formatARS(p.total)}</span>
          </div>
          {detalle && (
            <dl className="mt-3 space-y-1 rounded-xl bg-background-secondary-default p-3 text-base">
              <div><dt className="inline font-semibold text-text-secondary">Hora: </dt><dd className="inline text-text-primary">{new Date(p.created_at).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}</dd></div>
              {p.customer_phone && <div><dt className="inline font-semibold text-text-secondary">Teléfono: </dt><dd className="inline"><a className="font-semibold text-accent-700 underline" href={`tel:${p.customer_phone}`}>{p.customer_phone}</a></dd></div>}
              {p.payment_notes && <div><dt className="inline font-semibold text-text-secondary">Nota: </dt><dd className="inline text-text-primary">{p.payment_notes}</dd></div>}
            </dl>
          )}
          {bloqueado && (
            <button type="button" onClick={() => soundAlerts.playOrderAlert()} className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-amber-200 px-3 text-sm font-semibold text-amber-950">
              <IconVolumeOff size={18} /> Tocá acá para activar el sonido
            </button>
          )}
        </div>
        <div className="grid grid-cols-[2fr_1fr] gap-2 border-t border-border-table p-4">
          <Button type="button" variant="primary" size="large" disabled={ocupado === p.id} onClick={() => void aceptar()} className="min-h-14 text-lg">
            {ocupado === p.id ? <IconLoader2 className="size-5 animate-spin" /> : "Aceptar pedido"}
          </Button>
          <Button type="button" variant="secondary" size="large" onClick={() => setDetalle((v) => !v)} className="min-h-14">
            {detalle ? "Menos detalle" : "Ver detalle"}
          </Button>
        </div>
      </div>
    </div>
  );
}
