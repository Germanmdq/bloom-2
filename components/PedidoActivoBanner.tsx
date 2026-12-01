"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { EstadoPedidoChip } from "@/components/ui/status";
import { esActivo, mensajeCliente, type EstadoPedido } from "@/lib/orders/estados";
import { pedidoRecordado } from "@/lib/orders/mi-pedido";

type Activo = { id: string; estado: EstadoPedido; delivery: boolean };

async function buscar(): Promise<Activo | null> {
  const propio = pedidoRecordado();
  for (const url of [propio && `/api/mi-pedido?id=${propio}`, "/api/mi-pedido"]) {
    if (!url) continue;
    const res = await fetch(url, { cache: "no-store" });
    const pedido = res.ok ? (await res.json()).pedido : null;
    if (pedido && esActivo(pedido.estado)) return pedido;
  }
  return null;
}

/** Acceso a "Mi pedido". Solo aparece si hay un pedido en curso. */
export function PedidoActivoBanner() {
  const [pedido, setPedido] = useState<Activo | null>(null);

  useEffect(() => {
    let vivo = true;
    const cargar = () => {
      if (document.visibilityState !== "visible") return;
      buscar().then((p) => vivo && setPedido(p)).catch(() => {});
    };
    cargar();
    const t = setInterval(cargar, 30_000);
    document.addEventListener("visibilitychange", cargar);
    return () => {
      vivo = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", cargar);
    };
  }, []);

  if (!pedido) return null;
  return (
    <Link
      href={`/mi-pedido?id=${pedido.id}`}
      className="mx-4 mt-4 flex items-center justify-between gap-3 rounded-card border-2 border-gold bg-gold-soft p-4 text-ink"
    >
      <span className="min-w-0">
        <EstadoPedidoChip estado={pedido.estado} />
        <span className="mt-1.5 block text-lg font-bold leading-tight">{mensajeCliente(pedido.estado, pedido.delivery)}</span>
      </span>
      <span className={buttonVariants({ size: "sm" })}>Ver pedido</span>
    </Link>
  );
}
