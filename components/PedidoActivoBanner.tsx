"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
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
      className="mx-4 my-3 flex min-h-[64px] items-center justify-between gap-3 rounded-2xl bg-[#1a3028] px-5 py-3 text-[#f5e8ca] shadow-md"
    >
      <span>
        <span className="block text-sm font-bold opacity-80">Mi pedido</span>
        <span className="block text-lg font-black leading-tight">{mensajeCliente(pedido.estado, pedido.delivery)}</span>
      </span>
      <span className="shrink-0 rounded-xl bg-[#f5e8ca] px-4 py-2 text-base font-black text-[#1a3028]">Ver</span>
    </Link>
  );
}
