"use client";

import { IconCoffee } from "@tabler/icons-react";
import { PedidoWebCard, usePedidosWeb } from "@/components/dashboard/PedidosWeb";
import { PageHeader } from "@/components/ui/card";
import { Alert, EmptyState, Loading } from "@/components/ui/feedback";

export default function PedidosPage() {
  const { pedidos, sinCobrar, cargando, error } = usePedidosWeb();
  const grilla = "grid gap-3 md:grid-cols-2 xl:grid-cols-3";

  return (
    <div className="space-y-5">
      <PageHeader title="Pedidos web" className="mb-0" />
      {error && <Alert tone="bad">No se pudieron actualizar los pedidos. Revisá la conexión.</Alert>}
      {cargando ? (
        <Loading label="Buscando pedidos…" />
      ) : pedidos.length === 0 ? (
        <EmptyState icon={<IconCoffee size={32} />} title="No hay pedidos en curso" description="Cuando entre uno, suena hasta que alguien lo tome." />
      ) : (
        <div className={grilla}>{pedidos.map((p) => <PedidoWebCard key={p.id} pedido={p} />)}</div>
      )}

      {sinCobrar.length > 0 && (
        <section>
          <h2 className="mb-3 text-xl font-bold">Entregados sin cobrar ({sinCobrar.length})</h2>
          <div className={grilla}>{sinCobrar.map((p) => <PedidoWebCard key={p.id} pedido={p} />)}</div>
        </section>
      )}
    </div>
  );
}
