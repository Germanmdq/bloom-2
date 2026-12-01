"use client";

import Link from "next/link";
import { esActivo, mensajeCliente } from "@/lib/orders/estados";
import { usePedidoEnVivo } from "@/lib/orders/usePedidoEnVivo";

/** Pedido en curso, en vivo. No ocupa lugar si no hay ninguno. */
export function PedidoActivoBanner() {
  const { pedido } = usePedidoEnVivo();
  if (!pedido || !esActivo(pedido.estado)) return null;
  return (
    <Link
      href={`/mi-pedido?id=${pedido.id}`}
      className="mx-4 my-3 flex min-h-[64px] items-center justify-between gap-3 rounded-2xl bg-[#1a3028] px-5 py-3 text-[#f5e8ca] shadow-md"
    >
      <span>
        <span className="block text-sm font-bold opacity-80">Mi pedido{pedido.numero ? ` #${pedido.numero}` : ""}</span>
        <span className="block text-lg font-black leading-tight">{mensajeCliente(pedido.estado, pedido.delivery)}</span>
      </span>
      <span className="shrink-0 rounded-xl bg-[#f5e8ca] px-4 py-2 text-base font-black text-[#1a3028]">Ver</span>
    </Link>
  );
}
