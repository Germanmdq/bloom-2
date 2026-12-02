"use client";

import { Button } from "@/components/base/buttons/button";
import { etiquetaPedido, numeroPedido } from "@/lib/orders/etiqueta";
import { enVivo } from "@/lib/supabase/en-vivo";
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
  estados_hora: Record<string, string> | null;
  diferencia_cobro: number | null;
  ediciones: Array<{ en: string }> | null;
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
  recargar: () => Promise<void>;
};

const PedidosWebContext = createContext<Ctx | null>(null);
export function usePedidosWeb() {
  const ctx = useContext(PedidosWebContext);
  if (!ctx) throw new Error("Falta PedidosWebProvider");
  return ctx;
}

const COLS =
  "id, numero_dia, origen, status, total, items, created_at, customer_name, customer_phone, delivery_type, delivery_info, payment_notes, table_id, customer_id, payment_method, paid, es_cc, es_comanda, estados_hora, diferencia_cobro, ediciones";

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
      base().in("status", ["recibido", "tomado", "listo", "en_camino"]).order("created_at").limit(200),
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
    () => ({ pedidos, sinCobrar, esperandoPago, sinTomar, cargando, error, ocupado, cambiar, cobrar, recargar: () => { vistos.current = ""; return cargar(); } }),
    [pedidos, sinCobrar, esperandoPago, sinTomar, cargando, error, ocupado, cambiar, cobrar, cargar],
  );

  return (
    <PedidosWebContext.Provider value={valor}>
      {children}
    </PedidosWebContext.Provider>
  );
}

const MEDIO: Record<string, string> = { CASH: "Efectivo", CARD: "Tarjeta", BANK_TRANSFER: "Transferencia", MERCADO_PAGO: "Mercado Pago", SANTANDER_RIO: "Santander", GETNET: "Getnet" };

/** Estado del pago en palabras: va aparte del estado del pedido. */
export function textoPago(p: PedidoWeb): string {
  const medio = MEDIO[p.payment_method ?? ""];
  if (p.status === "pending_payment") return "Esperando el pago · Mercado Pago";
  if (p.es_comanda) return "Se cobra al cerrar la mesa";
  if (p.es_cc) return "A cuenta corriente";
  if (p.paid) return medio ? `Cobrado · ${medio}` : "Cobrado";
  return `Sin cobrar · ${medio ?? "Efectivo"} ${esDelivery(p) ? "al recibir" : p.table_id ? "en la mesa" : "al retirar"}`;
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
  // La altura de la banda queda en --aviso-alto: en el celular la pantalla se corre y nada queda tapado.
  const banda = useRef<HTMLDivElement>(null);
  const hay = Boolean(p);
  useEffect(() => {
    const raiz = document.documentElement;
    const el = banda.current;
    if (!hay || !el) return;
    raiz.setAttribute("data-aviso-activo", "");
    const medir = () => raiz.style.setProperty("--aviso-alto", `${Math.ceil(el.getBoundingClientRect().height)}px`);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => {
      ro.disconnect();
      raiz.removeAttribute("data-aviso-activo");
      raiz.style.removeProperty("--aviso-alto");
    };
  }, [hay]);

  if (!p) return null;
  const items = (Array.isArray(p.items) ? p.items : []).filter((i) => !i?.is_meta && i?.id !== "meta-customer");
  const delivery = esDelivery(p);
  const aceptar = async () => {
    const destino = pestanaDe(p);
    await cambiar(p, "tomado");
    irAPestana(destino);
    router.push(`/dashboard/tables?pestana=${destino}`);
  };

  // Banda arriba, sin fondo: el resto de la pantalla sigue usable (el contenedor no recibe clics).
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[300] flex justify-center sm:top-2 sm:px-3 md:left-80" data-aviso-banda>
      <div
        ref={banda}
        role="alert"
        aria-labelledby="aviso-pedido-titulo"
        data-aviso={p.id}
        className="pointer-events-auto w-full overflow-hidden bg-background-primary-default shadow-dropdown ring-2 ring-red-500 sm:max-w-[600px] sm:rounded-2xl"
      >
        <div className="flex max-h-[90px] items-center gap-2 px-3 py-2">
          <IconBellRinging size={22} className="shrink-0 animate-pulse text-red-600" />
          <div className="min-w-0 flex-1">
            {/* Compu y tablet: una línea. Celular: número y total arriba; tipo, nombre y "1 de N" abajo. */}
            <p id="aviso-pedido-titulo" className="flex min-w-0 gap-1 text-[15px] font-semibold text-text-primary">
              <span className="hidden truncate sm:inline">Pedido nuevo {numeroPedido(p)} · {etiquetaPedido(p)}</span>
              <span className="whitespace-nowrap sm:hidden">Nuevo {numeroPedido(p)}</span>
              <span className="shrink-0 whitespace-nowrap">· {formatARS(p.total)}</span>
            </p>
            <p className="truncate text-xs font-semibold text-text-secondary">
              <span className="sm:hidden">{etiquetaPedido(p)}{sinTomar.length > 1 ? " · " : ""}</span>
              {sinTomar.length > 1 && <span data-aviso-cuenta>1 de {sinTomar.length}<span className="hidden sm:inline"> pedidos nuevos</span></span>}
              {bloqueado && (
                <button type="button" onClick={() => soundAlerts.playOrderAlert()} className="ml-2 inline-flex items-center gap-1 text-amber-800 underline">
                  <IconVolumeOff size={14} /> activar sonido
                </button>
              )}
            </p>
          </div>
          <Button type="button" variant="secondary" size="large" onClick={() => setDetalle((v) => !v)} className="shrink-0 !min-h-11 !px-3" aria-expanded={detalle}>
            {detalle ? "Ocultar" : "Ver"}
          </Button>
          <Button type="button" variant="primary" size="large" disabled={ocupado === p.id} onClick={() => void aceptar()} className="shrink-0 !min-h-11 !px-4">
            {ocupado === p.id ? <IconLoader2 className="size-5 animate-spin" /> : "Aceptar"}
          </Button>
        </div>
        {detalle && (
          <div className="max-h-[50dvh] overflow-y-auto border-t border-border-table px-4 py-3 text-base" data-aviso-detalle>
            {delivery && p.delivery_info && <p className="font-medium text-text-secondary">📍 {p.delivery_info}</p>}
            <ul className="space-y-1">
              {items.map((i, n) => (
                <li key={n} className="flex justify-between gap-3">
                  <span className="min-w-0 break-words text-text-primary">
                    {Number(i.quantity) || 1}× {i.name}
                    {(i.observations || i.notes) && <span className="block text-sm text-amber-800">{i.observations || i.notes}</span>}
                  </span>
                  <span className="shrink-0 text-text-secondary">{formatARS((Number(i.price) || 0) * (Number(i.quantity) || 1))}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-text-secondary">{textoPago(p)} · {new Date(p.created_at).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}</p>
            {p.customer_phone && <a className="font-semibold text-accent-700 underline" href={`tel:${p.customer_phone}`}>{p.customer_phone}</a>}
            {p.payment_notes && <p className="text-text-primary"><strong>Nota:</strong> {p.payment_notes}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
