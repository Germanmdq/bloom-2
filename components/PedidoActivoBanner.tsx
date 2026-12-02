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
      className="mx-4 my-3 flex min-h-[64px] items-center justify-between gap-3 rounded-2xl bg-accent-700 px-5 py-3 text-white shadow-md"
    >
      <span>
        <span className="block text-sm font-semibold opacity-80">Mi pedido{pedido.numero ? ` #${pedido.numero}` : ""}</span>
        <span className="block text-lg font-semibold leading-tight">{mensajeCliente(pedido.estado, pedido.delivery)}</span>
      </span>
      <span className="shrink-0 rounded-xl bg-background-primary-default px-4 py-2 text-base font-semibold text-text-primary">Ver</span>
    </Link>
  );
}
