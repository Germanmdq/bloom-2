"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { IconArrowLeft, IconBell, IconCheck, IconLoader2 } from "@tabler/icons-react";
import { arsFormatter } from "@/lib/format";
import { ESTADO_LABEL, esActivo, mensajeCliente, pasosPedido } from "@/lib/orders/estados";
import { pedidoRecordado } from "@/lib/orders/mi-pedido";
import { activarPush, estadoPush, type EstadoPush } from "@/lib/push/client";
import { usePedidoEnVivo } from "@/lib/orders/usePedidoEnVivo";

const hora = (iso?: string) =>
  iso ? new Date(iso).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }) : "";

export default function MiPedidoPage() {
  const [fijo, setFijo] = useState<string | null>(""); // "" = todavía sin leer la dirección
  const { pedido, cargando, sinConexion, recargar: cargar } = usePedidoEnVivo({ fijo });
  const [push, setPush] = useState<EstadoPush>("no-disponible");
  const [activando, setActivando] = useState(false);

  useEffect(() => {
    setFijo(new URLSearchParams(window.location.search).get("id") ?? pedidoRecordado());
    setPush(estadoPush());
  }, []);

  // Se queda en este pedido: cuando termina, muestra el final en lugar de "no tenés un pedido".
  const pedidoId = pedido?.id;
  useEffect(() => {
    if (pedidoId) setFijo((f) => f || pedidoId);
  }, [pedidoId]);

  const id = pedido?.id;
  const activo = pedido ? esActivo(pedido.estado) : false;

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
      <div className="flex min-h-[100dvh] items-center justify-center bg-background-secondary-default">
        <IconLoader2 className="h-10 w-10 animate-spin text-text-primary" />
      </div>
    );
  }

  if (!pedido) {
    return (
      <main className="bloom-ui flex min-h-[100dvh] flex-col items-center justify-center gap-5 px-6 text-center">
        <h1 className="text-2xl font-semibold text-text-primary">
          {sinConexion ? "No pudimos conectarnos" : "No tenés un pedido en curso"}
        </h1>
        {sinConexion && (
          <button onClick={() => void cargar()} className="min-h-[56px] w-full max-w-sm rounded-2xl border-2 border-accent-600 text-lg font-semibold text-text-primary">
            Probar de nuevo
          </button>
        )}
        <Link href="/menu" className="flex min-h-[56px] w-full max-w-sm items-center justify-center rounded-2xl bg-accent-700 text-lg font-semibold text-white">
          Hacer un pedido
        </Link>
      </main>
    );
  }

  const cancelado = pedido.estado === "cancelado";
  const pasos = pasosPedido(pedido.delivery);
  const actual = pasos.indexOf(pedido.estado);

  return (
    <div className="bloom-ui min-h-[100dvh] pb-8">
      <header className="px-4 py-3">
        <Link href="/" className="inline-flex min-h-[44px] items-center gap-2 text-base font-semibold text-text-primary">
          <IconArrowLeft size={22} /> Inicio
        </Link>
      </header>

      <main className="mx-auto max-w-lg space-y-4 px-4">
        <section
          role="status"
          aria-live="assertive"
          className={`rounded-2xl px-5 py-6 text-center text-white ${cancelado ? "bg-red-700" : "bg-accent-700"}`}
        >
          <p className="text-base font-semibold opacity-80">Mi pedido{pedido.numero ? ` #${pedido.numero}` : ""}{pedido.mesa ? ` · Mesa ${pedido.mesa}` : ""}</p>
          <h1 className="mt-1 text-3xl font-semibold leading-tight">{mensajeCliente(pedido.estado, pedido.delivery)}</h1>
          {cancelado && <p className="mt-2 text-lg font-semibold">Si tenés dudas, comunicate con el local.</p>}
        </section>

        {sinConexion && (
          <p className="rounded-2xl bg-amber-100 px-4 py-3 text-base font-semibold text-amber-900">Sin conexión. Se actualiza solo cuando vuelva.</p>
        )}

        {!cancelado && (
          <ol className="glass-card p-5">
            {pasos.map((p, i) => {
              const hecho = i <= actual;
              return (
                <li key={p} aria-current={i === actual ? "step" : undefined} className="flex items-center gap-4 py-1.5">
                  <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${hecho ? "bg-emerald-600 text-white" : "bg-background-tertiary-default text-text-secondary"}`}>
                    {hecho && <IconCheck size={20} stroke={3} />}
                  </span>
                  <span className={`flex-1 text-lg ${i === actual ? "font-semibold text-text-primary" : hecho ? "font-semibold text-text-secondary" : "font-semibold text-text-secondary"}`}>
                    {ESTADO_LABEL[p]}
                  </span>
                  {hecho && <span className="text-base font-semibold text-text-secondary">{hora(pedido.horas[p])}</span>}
                </li>
              );
            })}
          </ol>
        )}

        {activo && push === "preguntar" && (
          <button
            onClick={avisarme}
            disabled={activando}
            className="flex min-h-[60px] w-full items-center justify-center gap-3 rounded-2xl bg-accent-100 px-4 text-lg font-semibold text-text-primary disabled:opacity-60"
          >
            {activando ? <IconLoader2 className="animate-spin" /> : <IconBell size={24} />} Avisarme en el teléfono
          </button>
        )}
        {activo && push === "activo" && <p className="text-center text-base font-semibold text-emerald-800">Te avisamos en este teléfono.</p>}
        {activo && push === "ios-instalar" && (
          <p className="rounded-2xl bg-background-primary-default px-4 py-3 text-base font-semibold text-text-secondary">
            Para recibir avisos en el iPhone: tocá Compartir y después “Agregar a inicio”. Mientras tanto, esta pantalla se actualiza sola.
          </p>
        )}

        <section className="glass-card p-5">
          <ul className="space-y-1 text-lg font-semibold text-text-primary">
            {pedido.items.map((i, n) => <li key={n}>{i.quantity} × {i.name}</li>)}
          </ul>
          <p className="mt-3 flex justify-between border-t border-border-table pt-3 text-xl font-semibold text-text-primary">
            <span>Total</span><span>{arsFormatter.format(pedido.total)}</span>
          </p>
        </section>
      </main>
    </div>
  );
}
