"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { IconArrowLeft, IconBell, IconCheck, IconLoader2 } from "@tabler/icons-react";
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

  if (cargando) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[#f7f5ef]">
        <IconLoader2 className="h-10 w-10 animate-spin text-[#1a3028]" />
      </div>
    );
  }

  if (!pedido) {
    return (
      <main className="flex min-h-[100dvh] flex-col items-center justify-center gap-5 bg-[#f7f5ef] px-6 text-center">
        <h1 className="text-2xl font-black text-[#1a3028]">
          {sinConexion ? "No pudimos conectarnos" : "No tenés un pedido en curso"}
        </h1>
        {sinConexion && (
          <button onClick={() => void cargar()} className="min-h-[56px] w-full max-w-sm rounded-2xl border-2 border-[#1a3028] text-lg font-black text-[#1a3028]">
            Probar de nuevo
          </button>
        )}
        <Link href="/menu" className="flex min-h-[56px] w-full max-w-sm items-center justify-center rounded-2xl bg-[#1a3028] text-lg font-black text-white">
          Hacer un pedido
        </Link>
      </main>
    );
  }

  const cancelado = pedido.estado === "cancelado";
  const pasos = pasosPedido(pedido.delivery);
  const actual = pasos.indexOf(pedido.estado);

  return (
    <div className="min-h-[100dvh] bg-[#f7f5ef] pb-8">
      <header className="px-4 py-3">
        <Link href="/" className="inline-flex min-h-[44px] items-center gap-2 text-base font-bold text-[#1a3028]">
          <IconArrowLeft size={22} /> Inicio
        </Link>
      </header>

      <main className="mx-auto max-w-lg space-y-4 px-4">
        <section
          role="status"
          aria-live="assertive"
          className={`rounded-3xl px-5 py-6 text-center text-white ${cancelado ? "bg-red-700" : "bg-[#1a3028]"}`}
        >
          <p className="text-base font-bold opacity-80">Mi pedido</p>
          <h1 className="mt-1 text-3xl font-black leading-tight">{mensajeCliente(pedido.estado, pedido.delivery)}</h1>
          {cancelado && <p className="mt-2 text-lg font-semibold">Si tenés dudas, comunicate con el local.</p>}
        </section>

        {sinConexion && (
          <p className="rounded-2xl bg-amber-100 px-4 py-3 text-base font-bold text-amber-900">Sin conexión. Se actualiza solo cuando vuelva.</p>
        )}

        {!cancelado && (
          <ol className="rounded-3xl bg-white p-5">
            {pasos.map((p, i) => {
              const hecho = i <= actual;
              return (
                <li key={p} aria-current={i === actual ? "step" : undefined} className="flex items-center gap-4 py-1.5">
                  <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${hecho ? "bg-emerald-600 text-white" : "bg-neutral-200 text-neutral-400"}`}>
                    {hecho && <IconCheck size={20} stroke={3} />}
                  </span>
                  <span className={`flex-1 text-lg ${i === actual ? "font-black text-[#1a3028]" : hecho ? "font-bold text-neutral-700" : "font-semibold text-neutral-500"}`}>
                    {ESTADO_LABEL[p]}
                  </span>
                  {hecho && <span className="text-base font-semibold text-neutral-500">{hora(pedido.horas[p])}</span>}
                </li>
              );
            })}
          </ol>
        )}

        {activo && push === "preguntar" && (
          <button
            onClick={avisarme}
            disabled={activando}
            className="flex min-h-[60px] w-full items-center justify-center gap-3 rounded-2xl bg-[#c4b896] px-4 text-lg font-black text-[#1a3028] disabled:opacity-60"
          >
            {activando ? <IconLoader2 className="animate-spin" /> : <IconBell size={24} />} Avisarme en el teléfono
          </button>
        )}
        {activo && push === "activo" && <p className="text-center text-base font-bold text-emerald-800">Te avisamos en este teléfono.</p>}
        {activo && push === "ios-instalar" && (
          <p className="rounded-2xl bg-white px-4 py-3 text-base font-semibold text-neutral-700">
            Para recibir avisos en el iPhone: tocá Compartir y después “Agregar a inicio”. Mientras tanto, esta pantalla se actualiza sola.
          </p>
        )}

        <section className="rounded-3xl bg-white p-5">
          <ul className="space-y-1 text-lg font-semibold text-neutral-800">
            {pedido.items.map((i, n) => <li key={n}>{i.quantity} × {i.name}</li>)}
          </ul>
          <p className="mt-3 flex justify-between border-t border-neutral-200 pt-3 text-xl font-black text-[#1a3028]">
            <span>Total</span><span>{arsFormatter.format(pedido.total)}</span>
          </p>
        </section>
      </main>
    </div>
  );
}
