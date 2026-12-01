"use client";

import { IconLoader2 } from "@tabler/icons-react";
import { PedidoWebCard, usePedidosWeb } from "@/components/dashboard/PedidosWeb";

export default function PedidosPage() {
  const { pedidos, sinCobrar, cargando, error } = usePedidosWeb();

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-black text-neutral-950">Pedidos web</h1>
      {error && (
        <p className="rounded-2xl bg-red-100 px-4 py-3 text-base font-bold text-red-800">
          No se pudieron actualizar los pedidos. Revisá la conexión.
        </p>
      )}
      {cargando ? (
        <IconLoader2 className="mx-auto my-16 animate-spin text-neutral-500" size={36} />
      ) : pedidos.length === 0 ? (
        <p className="rounded-3xl bg-white p-8 text-center text-lg font-bold text-neutral-600">No hay pedidos en curso.</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {pedidos.map((p) => <PedidoWebCard key={p.id} pedido={p} />)}
        </div>
      )}

      {sinCobrar.length > 0 && (
        <section>
          <h2 className="mb-3 text-xl font-black text-neutral-950">Entregados sin cobrar ({sinCobrar.length})</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {sinCobrar.map((p) => <PedidoWebCard key={p.id} pedido={p} />)}
          </div>
        </section>
      )}
    </div>
  );
}
