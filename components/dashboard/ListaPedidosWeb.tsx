"use client";

import { IconLoader2 } from "@tabler/icons-react";
import { pestanaDe, type Pestana } from "@/lib/orders/pestana";
import { PedidoWebCard, usePedidosWeb } from "./PedidosWeb";

/** Pedidos web de una pestaña (Retiro, Delivery o los de mesa por QR): activos, sin cobrar y esperando pago online. */
export function ListaPedidosWeb({ tipo }: { tipo: Pestana }) {
  const { pedidos, sinCobrar, esperandoPago, cargando, error } = usePedidosWeb();
  const de = (lista: typeof pedidos) => lista.filter((p) => pestanaDe(p) === tipo);
  const activos = de(pedidos), cobrar = de(sinCobrar), online = de(esperandoPago);
  const grilla = "grid gap-4 md:grid-cols-2 xl:grid-cols-3";
  return (
    <div className="space-y-6" data-lista-pedidos={tipo}>
      {error && <p className="rounded-2xl bg-red-100 px-4 py-3 text-base font-semibold text-red-800">No se pudieron actualizar los pedidos. Revisá la conexión.</p>}
      {cargando ? (
        <IconLoader2 className="mx-auto my-16 animate-spin text-text-secondary" size={36} />
      ) : activos.length === 0 && cobrar.length === 0 && online.length === 0 ? (
        <p className="rounded-2xl bg-background-primary-default p-8 text-center text-lg font-semibold text-text-secondary">
          {tipo === "salon" ? "No hay pedidos por QR de mesa en curso." : `No hay pedidos de ${tipo === "retiro" ? "retiro" : "delivery"} en curso.`}
        </p>
      ) : (
        <>
          {activos.length > 0 && <div className={grilla}>{activos.map((p) => <PedidoWebCard key={p.id} pedido={p} />)}</div>}
          {cobrar.length > 0 && (
            <section>
              <h2 className="mb-3 text-xl font-semibold text-text-primary">Entregados sin cobrar ({cobrar.length})</h2>
              <div className={grilla}>{cobrar.map((p) => <PedidoWebCard key={p.id} pedido={p} />)}</div>
            </section>
          )}
          {online.length > 0 && (
            <section>
              <h2 className="mb-1 text-xl font-semibold text-text-primary">Esperando pago con Mercado Pago ({online.length})</h2>
              <p className="mb-3 text-base text-text-secondary">No se preparan hasta que se paguen. Si el cliente no lo va a pagar, cancelalo.</p>
              <div className={grilla}>{online.map((p) => <PedidoWebCard key={p.id} pedido={p} />)}</div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
