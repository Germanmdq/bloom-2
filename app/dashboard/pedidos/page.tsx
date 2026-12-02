"use client";

import { ListaPedidosWeb } from "@/components/dashboard/ListaPedidosWeb";
import { PestanasPedidos, usePestana } from "@/components/dashboard/PestanasPedidos";

export default function PedidosPage() {
  const [pestana, setPestana] = usePestana();
  return (
    <div className="space-y-2">
      <h1 className="mb-3 text-2xl font-semibold text-text-primary">Pedidos web</h1>
      <PestanasPedidos valor={pestana} onCambio={setPestana} />
      <ListaPedidosWeb tipo={pestana} />
    </div>
  );
}
