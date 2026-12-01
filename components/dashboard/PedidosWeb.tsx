"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { IconBellRinging, IconLoader2, IconVolumeOff } from "@tabler/icons-react";
import { toast } from "sonner";
import { soundAlerts } from "@/lib/audio/sound-alerts";
import { formatARS } from "@/lib/format";
import { ESTADO_LABEL, esActivo, esDelivery, normalizarEstado, siguientePaso, type EstadoPedido } from "@/lib/orders/estados";
import { createClient } from "@/lib/supabase/client";

export type PedidoWeb = {
  id: string;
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
  paid: boolean;
  es_cc: boolean;
  es_comanda: boolean;
};

type Ctx = {
  pedidos: PedidoWeb[];
  sinCobrar: PedidoWeb[];
  sinTomar: PedidoWeb[];
  cargando: boolean;
  error: boolean;
  ocupado: string | null;
  cambiar: (p: PedidoWeb, estado: EstadoPedido) => Promise<void>;
};

const PedidosWebContext = createContext<Ctx | null>(null);
export function usePedidosWeb() {
  const ctx = useContext(PedidosWebContext);
  if (!ctx) throw new Error("Falta PedidosWebProvider");
  return ctx;
}

const COLS =
  "id, status, total, items, created_at, customer_name, customer_phone, delivery_type, delivery_info, payment_notes, table_id, paid, es_cc, es_comanda";

/** Única fuente de pedidos web del panel: Realtime + control cada 10 s. La alarma suena hasta que se toman todos. */
export function PedidosWebProvider({ children }: { children: React.ReactNode }) {
  const [supabase] = useState(() => createClient());
  const [activos, setActivos] = useState<PedidoWeb[]>([]);
  const [sinCobrar, setSinCobrar] = useState<PedidoWeb[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const vistos = useRef<string>("");

  const cargar = useCallback(async () => {
    const base = () => supabase.from("orders").select(COLS).eq("origen", "web");
    const [a, b] = await Promise.all([
      base().in("status", ["recibido", "tomado", "en_preparacion", "listo", "en_camino"]).order("created_at").limit(200),
      base().eq("status", "entregado").eq("paid", false).eq("es_cc", false).eq("es_comanda", false).order("created_at").limit(100),
    ]);
    setCargando(false);
    setError(Boolean(a.error || b.error));
    if (a.error || b.error) return;
    const firma = JSON.stringify([a.data, b.data]);
    if (firma === vistos.current) return;
    vistos.current = firma;
    setActivos(a.data as PedidoWeb[]);
    setSinCobrar(b.data as PedidoWeb[]);
    window.dispatchEvent(new CustomEvent("bloom-refresh-tables"));
  }, [supabase]);

  useEffect(() => {
    void cargar();
    const canal = supabase
      .channel("pedidos-web-panel")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: "origen=eq.web" }, () => void cargar())
      .subscribe();
    const t = setInterval(() => void cargar(), 15_000);
    const alVolver = () => document.visibilityState === "visible" && void cargar();
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", alVolver);
      void supabase.removeChannel(canal);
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

  // Nuevos primero; después, por orden de llegada.
  const pedidos = useMemo(
    () => [...sinTomar, ...activos.filter((p) => normalizarEstado(p.status) !== "recibido")],
    [activos, sinTomar],
  );

  const valor = useMemo(
    () => ({ pedidos, sinCobrar, sinTomar, cargando, error, ocupado, cambiar }),
    [pedidos, sinCobrar, sinTomar, cargando, error, ocupado, cambiar],
  );

  return (
    <PedidosWebContext.Provider value={valor}>
      {children}
    </PedidosWebContext.Provider>
  );
}

function destino(p: PedidoWeb) {
  if (p.es_comanda && p.table_id) return `Mesa ${p.table_id}`;
  return esDelivery(p) ? "Delivery" : "Retiro";
}

export function PedidoWebCard({ pedido: p }: { pedido: PedidoWeb }) {
  const { cambiar, ocupado } = usePedidosWeb();
  const [cancelando, setCancelando] = useState(false);
  const estado = normalizarEstado(p.status) as EstadoPedido;
  const paso = siguientePaso(p.status, esDelivery(p));
  const nuevo = estado === "recibido";
  const espera = ocupado === p.id;
  const items = (Array.isArray(p.items) ? p.items : []).filter((i) => !i?.is_meta && i?.id !== "meta-customer");

  return (
    <article className={`flex flex-col rounded-3xl border-4 bg-white p-4 ${nuevo ? "border-red-600" : "border-neutral-200"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-base font-bold text-neutral-600">
            {destino(p)} · {new Date(p.created_at).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}
          </p>
          <h3 className="break-words text-xl font-black text-neutral-950">{p.customer_name || "Cliente"}</h3>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-xl font-black text-neutral-950">{formatARS(p.total)}</p>
          <p className={`text-base font-bold ${nuevo ? "text-red-700" : "text-neutral-600"}`}>{ESTADO_LABEL[estado]}</p>
        </div>
      </div>

      <ul className="my-3 flex-1 space-y-1 text-lg font-semibold text-neutral-900">
        {items.map((i, n) => (
          <li key={n}>
            {Number(i.quantity) || 1} × {i.name}
            {(i.observations || i.notes) && <span className="block text-base text-amber-800">{i.observations || i.notes}</span>}
          </li>
        ))}
      </ul>
      {p.delivery_info && <p className="text-base font-semibold text-neutral-700">📍 {p.delivery_info}</p>}
      {p.payment_notes && <p className="text-base font-semibold text-amber-800">📝 {p.payment_notes}</p>}
      {p.customer_phone && (
        <a href={`tel:${p.customer_phone}`} className="inline-flex min-h-[44px] items-center text-base font-bold text-[#2d4a3e] underline">
          Llamar: {p.customer_phone}
        </a>
      )}

      {cancelando ? (
        <div className="mt-3 rounded-2xl bg-red-50 p-3">
          <p className="text-lg font-black text-red-800">¿Cancelar este pedido?</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button onClick={() => setCancelando(false)} className="min-h-[56px] rounded-2xl border-2 border-neutral-400 bg-white text-lg font-black text-neutral-800">
              No
            </button>
            <button
              disabled={espera}
              onClick={() => void cambiar(p, "cancelado").then(() => setCancelando(false))}
              className="min-h-[56px] rounded-2xl bg-red-700 text-lg font-black text-white disabled:opacity-60"
            >
              Sí, cancelar
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          {paso && (
            <button
              disabled={espera}
              onClick={() => void cambiar(p, paso.estado)}
              className={`flex min-h-[64px] w-full items-center justify-center rounded-2xl text-xl font-black text-white disabled:opacity-60 ${nuevo ? "bg-red-700" : "bg-[#2d4a3e]"}`}
            >
              {espera ? <IconLoader2 className="animate-spin" /> : paso.boton}
            </button>
          )}
          <div className="flex gap-2">
            {!p.paid && !p.es_cc && !p.es_comanda && !nuevo && (
              <Link href={`/dashboard/tables?order=${p.id}`} className="flex min-h-[48px] flex-1 items-center justify-center rounded-2xl border-2 border-[#2d4a3e] text-base font-black text-[#2d4a3e]">
                Cobrar
              </Link>
            )}
            {paso && (
              <button onClick={() => setCancelando(true)} className="min-h-[48px] flex-1 rounded-2xl text-base font-bold text-red-700">
                Cancelar
              </button>
            )}
          </div>
        </div>
      )}
    </article>
  );
}

/** Aviso fijo en todo el panel: no se puede cerrar, desaparece cuando se toman los pedidos. */
export function PedidosSinTomar({ oculto = false }: { oculto?: boolean }) {
  const { sinTomar } = usePedidosWeb();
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

  return (
    <>
      {bloqueado && (
        <button
          onClick={() => soundAlerts.playOrderAlert()}
          className="mb-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-amber-200 px-4 text-base font-black text-amber-950"
        >
          <IconVolumeOff size={22} /> Tocá acá para activar el sonido
        </button>
      )}
      {sinTomar.length > 0 && (
        <section role="alert" className="mb-5 rounded-3xl bg-red-100 p-3">
          <Link href="/dashboard/pedidos" className="flex min-h-[48px] items-center gap-3 px-1 text-xl font-black text-red-800">
            <IconBellRinging size={28} />
            {sinTomar.length === 1 ? "1 pedido sin tomar" : `${sinTomar.length} pedidos sin tomar`}
          </Link>
          {!oculto && (
            <div className="mt-2 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {sinTomar.slice(0, 3).map((p) => <PedidoWebCard key={p.id} pedido={p} />)}
            </div>
          )}
        </section>
      )}
    </>
  );
}
