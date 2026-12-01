"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { IconBellRinging, IconMapPin, IconPhone, IconVolumeOff } from "@tabler/icons-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { EstadoPedidoChip } from "@/components/ui/status";
import { soundAlerts } from "@/lib/audio/sound-alerts";
import { formatARS } from "@/lib/format";
import { esDelivery, normalizarEstado, siguientePaso, type EstadoPedido } from "@/lib/orders/estados";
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
    setActivos(a.data as PedidoWeb[]);
    setSinCobrar(b.data as PedidoWeb[]);
    const firma = a.data.map((o: any) => `${o.id}${o.status}`).join();
    if (firma !== vistos.current) {
      vistos.current = firma;
      window.dispatchEvent(new CustomEvent("bloom-refresh-tables"));
    }
  }, [supabase]);

  useEffect(() => {
    void cargar();
    const canal = supabase
      .channel("pedidos-web-panel")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => void cargar())
      .subscribe();
    const t = setInterval(() => void cargar(), 10_000);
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

  return (
    <PedidosWebContext.Provider value={{ pedidos, sinCobrar, sinTomar, cargando, error, ocupado, cambiar }}>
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
    <motion.article
      layout="position"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className={`flex flex-col gap-3 rounded-card border-2 bg-surface p-4 ${nuevo ? "border-brand" : "border-line"}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <EstadoPedidoChip estado={estado} />
        <span className="text-base font-semibold text-ink-soft">
          {destino(p)}, {new Date(p.created_at).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}
        </span>
      </div>
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 break-words text-2xl font-bold leading-tight">{p.customer_name || "Cliente"}</h3>
        <span className="shrink-0 text-2xl font-bold tabular-nums">{formatARS(p.total)}</span>
      </div>

      <ul className="flex-1 space-y-1 text-lg font-semibold">
        {items.map((i, n) => (
          <li key={n}>
            {Number(i.quantity) || 1} × {i.name}
            {(i.observations || i.notes) && <span className="block font-medium text-gold-ink">{i.observations || i.notes}</span>}
          </li>
        ))}
      </ul>
      {p.payment_notes && <p className="rounded-control bg-gold-soft px-4 py-3 text-lg font-semibold">{p.payment_notes}</p>}
      {p.delivery_info && <p className="flex gap-2 text-lg"><IconMapPin size={24} className="shrink-0" /> {p.delivery_info}</p>}

      {cancelando ? (
        <div className="space-y-3 rounded-control bg-bad-soft p-4">
          <p className="text-xl font-bold text-bad">¿Cancelar este pedido?</p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="soft" onClick={() => setCancelando(false)}>No</Button>
            <Button variant="danger" loading={espera} onClick={() => void cambiar(p, "cancelado").then(() => setCancelando(false))}>Sí, cancelar</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {paso && <Button block size="lg" loading={espera} onClick={() => void cambiar(p, paso.estado)}>{paso.boton}</Button>}
          <div className="flex flex-wrap gap-2 [&>*]:flex-1">
            {!p.paid && !p.es_cc && !p.es_comanda && !nuevo && (
              <Button asChild size="sm" variant="outline"><Link href={`/dashboard/tables?order=${p.id}`}>Cobrar</Link></Button>
            )}
            {p.customer_phone && <Button asChild size="sm" variant="soft"><a href={`tel:${p.customer_phone}`}><IconPhone size={22} /> Llamar</a></Button>}
            {paso && <Button size="sm" variant="danger-soft" onClick={() => setCancelando(true)}>Cancelar</Button>}
          </div>
        </div>
      )}
    </motion.article>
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
        <Button block size="sm" variant="gold" className="mb-3" onClick={() => soundAlerts.playOrderAlert()}>
          <IconVolumeOff size={24} /> Tocá acá para activar el sonido
        </Button>
      )}
      {sinTomar.length > 0 && (
        <section role="alert" className="mb-5">
          <Link href="/dashboard/pedidos" className="flex min-h-14 items-center gap-3 rounded-card bg-bad px-4 py-3 text-xl font-bold text-white">
            <IconBellRinging size={30} className="shrink-0" />
            {sinTomar.length === 1 ? "1 pedido sin tomar" : `${sinTomar.length} pedidos sin tomar`}
          </Link>
          {!oculto && (
            <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {sinTomar.slice(0, 3).map((p) => <PedidoWebCard key={p.id} pedido={p} />)}
            </div>
          )}
        </section>
      )}
    </>
  );
}
