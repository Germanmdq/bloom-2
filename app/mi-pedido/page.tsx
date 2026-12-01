"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Card, CardTitle, Row } from "@/components/ui/card";
import { Alert, EmptyState, Loading } from "@/components/ui/feedback";
import { EstadoPedidoChip } from "@/components/ui/status";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { IconArrowLeft, IconBell, IconCheck, IconCoffee } from "@tabler/icons-react";
import { arsFormatter } from "@/lib/format";
import { soundAlerts } from "@/lib/audio/sound-alerts";
import { ESTADO_LABEL, esActivo, mensajeCliente, pasosPedido, type EstadoPedido } from "@/lib/orders/estados";
import { olvidarPedido, pedidoRecordado } from "@/lib/orders/mi-pedido";
import { activarPush, estadoPush, type EstadoPush } from "@/lib/push/client";
import { createClient } from "@/lib/supabase/client";

type Pedido = {
  id: string;
  estado: EstadoPedido;
  delivery: boolean;
  total: number;
  creado: string;
  horas: Record<string, string>;
  items: Array<{ name: string; quantity: number }>;
  enVivo: boolean;
};

const hora = (iso?: string) =>
  iso ? new Date(iso).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }) : "";

export default function MiPedidoPage() {
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [cargando, setCargando] = useState(true);
  const [sinConexion, setSinConexion] = useState(false);
  const [push, setPush] = useState<EstadoPush>("no-disponible");
  const [activando, setActivando] = useState(false);
  const idRef = useRef<string | null>(null);
  const estadoRef = useRef<EstadoPedido | null>(null);

  const cargar = useCallback(async () => {
    try {
      const res = await fetch(idRef.current ? `/api/mi-pedido?id=${idRef.current}` : "/api/mi-pedido", { cache: "no-store" });
      if (!res.ok) throw new Error();
      const p = (await res.json()).pedido as Pedido | null;
      setSinConexion(false);
      setPedido(p);
      if (!p) return;
      idRef.current = p.id;
      if (estadoRef.current && estadoRef.current !== p.estado) {
        try { soundAlerts.playOrderAlert(); } catch {}
        try { navigator.vibrate?.([200, 100, 200]); } catch {}
      }
      estadoRef.current = p.estado;
      if (!esActivo(p.estado) && pedidoRecordado() === p.id) olvidarPedido();
    } catch {
      setSinConexion(true);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    idRef.current = new URLSearchParams(window.location.search).get("id") ?? pedidoRecordado();
    setPush(estadoPush());
    void cargar();
    const alVolver = () => document.visibilityState === "visible" && void cargar();
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("online", alVolver);
    return () => {
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("online", alVolver);
    };
  }, [cargar]);

  const id = pedido?.id;
  const enVivo = pedido?.enVivo;
  const activo = pedido ? esActivo(pedido.estado) : false;

  // En vivo con Realtime; además consulta cada tanto por si el teléfono cortó la conexión.
  useEffect(() => {
    if (!id || !activo) return;
    const t = setInterval(() => void cargar(), enVivo ? 20_000 : 6_000);
    if (!enVivo) return () => clearInterval(t);
    const supabase = createClient();
    const canal = supabase
      .channel(`mi-pedido-${id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "orders", filter: `id=eq.${id}` }, () => void cargar())
      .subscribe();
    return () => {
      clearInterval(t);
      void supabase.removeChannel(canal);
    };
  }, [id, enVivo, activo, cargar]);

  // Si ya había dado permiso, los avisos quedan activos para este pedido sin preguntar.
  useEffect(() => {
    if (id && activo && estadoPush() === "activo") void activarPush(id).catch(() => {});
  }, [id, activo]);

  async function avisarme() {
    if (!id) return;
    setActivando(true);
    try {
      setPush(await activarPush(id));
    } catch {
      setPush("no-disponible");
    } finally {
      setActivando(false);
    }
  }

  if (cargando) return <Loading full label="Buscando tu pedido…" />;

  if (!pedido) {
    return (
      <main className="mx-auto flex min-h-[100dvh] max-w-lg flex-col justify-center gap-4 p-4">
        <EmptyState
          icon={<IconCoffee size={32} />}
          title={sinConexion ? "No pudimos conectarnos" : "No tenés un pedido en curso"}
          description={sinConexion ? "Revisá tu conexión y probá de nuevo." : "Cuando hagas uno, lo vas a poder seguir desde acá."}
        >
          <div className="space-y-2">
            {sinConexion && <Button block onClick={() => void cargar()}>Probar de nuevo</Button>}
            <Button asChild block variant={sinConexion ? "soft" : "primary"}><Link href="/menu">Ver el menú</Link></Button>
          </div>
        </EmptyState>
      </main>
    );
  }

  const cancelado = pedido.estado === "cancelado";
  const pasos = pasosPedido(pedido.delivery);
  const actual = pasos.indexOf(pedido.estado);

  return (
    <div className="min-h-[100dvh] bg-page pb-8">
      <header className="mx-auto flex max-w-lg items-center justify-between gap-3 px-4 py-2">
        <Button asChild variant="ghost" size="sm" className="-ml-3"><Link href="/"><IconArrowLeft size={24} /> Inicio</Link></Button>
        <EstadoPedidoChip estado={pedido.estado} />
      </header>

      <main className="mx-auto max-w-lg space-y-4 px-4">
        <section role="status" aria-live="assertive" className={`rounded-card px-5 py-6 ${cancelado ? "bg-bad text-white" : "bg-brand text-cream"}`}>
          <p className="text-lg font-semibold">Mi pedido</p>
          <AnimatePresence mode="wait" initial={false}>
            <motion.h1
              key={pedido.estado}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.22 }}
              className="mt-1 text-4xl font-bold leading-tight"
            >
              {mensajeCliente(pedido.estado, pedido.delivery)}
            </motion.h1>
          </AnimatePresence>
          {cancelado && <p className="mt-2 text-lg">Si tenés dudas, comunicate con el local.</p>}
        </section>

        {sinConexion && <Alert tone="warn">Sin conexión. Se actualiza solo cuando vuelva.</Alert>}

        {!cancelado && (
          <Card className="py-4">
            <ol>
              {pasos.map((p, i) => {
                const hecho = i <= actual;
                const esActual = i === actual;
                return (
                  <li key={p} aria-current={esActual ? "step" : undefined} className="relative flex min-h-14 items-center gap-4">
                    {i < pasos.length - 1 && (
                      <span aria-hidden className={`absolute left-[17px] top-1/2 h-full w-0.5 transition-colors duration-300 ${i < actual ? "bg-brand" : "bg-line"}`} />
                    )}
                    <span className={`z-10 grid size-9 shrink-0 place-items-center rounded-full border-2 transition-colors duration-300 ${hecho ? "border-brand bg-brand text-cream" : "border-line bg-surface"}`}>
                      {hecho && <IconCheck size={20} stroke={3} aria-hidden />}
                    </span>
                    <span className={`flex-1 text-lg leading-tight ${esActual ? "font-bold text-ink" : "font-medium text-ink-soft"}`}>{ESTADO_LABEL[p]}</span>
                    {hecho && <span className="text-base tabular-nums text-ink-soft">{hora(pedido.horas[p])}</span>}
                  </li>
                );
              })}
            </ol>
          </Card>
        )}

        {activo && push === "preguntar" && (
          <Button block size="lg" variant="gold" onClick={avisarme} loading={activando}>
            {!activando && <IconBell size={26} />} Avisarme en el teléfono
          </Button>
        )}
        {activo && push === "activo" && <Alert tone="ok">Te avisamos en este teléfono.</Alert>}
        {activo && push === "ios-instalar" && (
          <Alert>Para recibir avisos en el iPhone, tocá Compartir y después “Agregar a inicio”. Mientras tanto, esta pantalla se actualiza sola.</Alert>
        )}

        <Card>
          <CardTitle>Lo que pediste</CardTitle>
          <div className="mt-2">
            {pedido.items.map((i, n) => <Row key={n} label={i.name}>{i.quantity}</Row>)}
            <Row strong label="Total">{arsFormatter.format(pedido.total)}</Row>
          </div>
        </Card>
      </main>
    </div>
  );
}
