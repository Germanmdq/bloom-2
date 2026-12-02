"use client";

import { IconLoader2 } from "@tabler/icons-react";
import { pestanaDe, type Pestana } from "@/lib/orders/pestana";
import { normalizarEstado } from "@/lib/orders/estados";
import { PedidoWebCard, usePedidosWeb } from "./PedidosWeb";

/** Pedidos web de una pestaña (Retiro, Delivery o los de mesa por QR): activos, sin cobrar y esperando pago online. */
export function ListaPedidosWeb({ tipo }: { tipo: Pestana }) {
  const { pedidos, sinCobrar, esperandoPago, cargando, error } = usePedidosWeb();
  const de = (lista: typeof pedidos) => lista.filter((p) => pestanaDe(p) === tipo);
  const activos = de(pedidos), cobrar = de(sinCobrar), online = de(esperandoPago);
  const grilla = "grid grid-cols-[minmax(0,1fr)] items-start gap-3 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4";
  const nuevos = activos.filter((p) => normalizarEstado(p.status) === "recibido");
  const enCurso = activos.filter((p) => normalizarEstado(p.status) !== "recibido");
  const seccion = (titulo: string, lista: typeof pedidos, clave: string) =>
    lista.length > 0 && (
      <section data-seccion={clave}>
        <h2 className="mb-2 text-lg font-semibold text-text-primary">{titulo} <span className="text-text-secondary">({lista.length})</span></h2>
        <div className={grilla}>{lista.map((p) => <PedidoWebCard key={p.id} pedido={p} />)}</div>
      </section>
    );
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
          {seccion("Nuevos", nuevos, "nuevos")}
          {seccion("En curso", enCurso, "en-curso")}
          {seccion("Entregados sin cobrar", cobrar, "sin-cobrar")}
          {online.length > 0 && (
            <section>
              <h2 className="mb-1 text-lg font-semibold text-text-primary">Esperando pago con Mercado Pago <span className="text-text-secondary">({online.length})</span></h2>
              <p className="mb-3 text-base text-text-secondary">No se preparan hasta que se paguen. Si el cliente no lo va a pagar, cancelalo.</p>
              <div className={grilla}>{online.map((p) => <PedidoWebCard key={p.id} pedido={p} />)}</div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
