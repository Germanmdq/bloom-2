"use client";

import { useCallback, useEffect, useState } from "react";
import { IconLoader2 } from "@tabler/icons-react";
import { toast } from "sonner";
import { Button } from "@/components/base/buttons/button";
import { ESTADO_LABEL, esDelivery, normalizarEstado, siguientePaso, type EstadoPedido } from "@/lib/orders/estados";
import { createClient } from "@/lib/supabase/client";
import { enVivo } from "@/lib/supabase/en-vivo";
import { textoPago, type PedidoWeb } from "./PedidosWeb";

const COLS = "id, numero_dia, status, delivery_type, table_id, customer_id, payment_method, paid, es_cc, es_comanda";

/**
 * Estado y pago de un pedido web dentro de su ficha (POS), con el botón del paso siguiente y Cancelar.
 * Igual en la compu y en el celular. El cambio le llega al cliente en vivo (/api/orders/estado).
 */
export function EstadoPedidoWeb({ orderId }: { orderId: string }) {
  const [p, setP] = useState<PedidoWeb | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [cancelando, setCancelando] = useState(false);

  const cargar = useCallback(async () => {
    const { data } = await createClient().from("orders").select(COLS).eq("id", orderId).maybeSingle();
    if (data) setP(data as unknown as PedidoWeb);
  }, [orderId]);

  useEffect(() => {
    void cargar();
    const supabase = createClient();
    return enVivo(supabase, () =>
      supabase
        .channel(`ficha-pedido-${orderId}`)
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "orders", filter: `id=eq.${orderId}` }, () => void cargar())
        .subscribe(),
    );
  }, [orderId, cargar]);

  async function cambiar(estado: EstadoPedido) {
    setOcupado(true);
    try {
      const res = await fetch("/api/orders/estado", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, estado }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) toast.error(json.error ?? "No se pudo cambiar el estado.");
    } catch {
      toast.error("Sin conexión. Probá de nuevo.");
    } finally {
      setCancelando(false);
      await cargar();
      setOcupado(false);
    }
  }

  if (!p) return null;
  const estado = normalizarEstado(p.status);
  const esperaPago = estado === "pending_payment";
  const paso = esperaPago ? null : siguientePaso(p.status, esDelivery(p));
  const terminado = estado === "entregado" || estado === "cancelado";

  return (
    <div data-estado-pedido={estado} className="shrink-0 border-b border-border-table bg-background-primary-default px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-base">
        <span className="font-semibold text-text-primary">
          {p.numero_dia ? `#${p.numero_dia} · ` : ""}Pedido: {esperaPago ? "esperando el pago" : ESTADO_LABEL[estado as EstadoPedido]}
        </span>
        <span className="font-semibold text-text-secondary">Pago: {textoPago(p)}</span>
      </div>
      {!terminado && (
        cancelando ? (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="text-base font-semibold text-red-800">¿Cancelar este pedido?</span>
            <Button variant="secondary" size="large" type="button" onClick={() => setCancelando(false)}>No</Button>
            <Button variant="danger" size="large" type="button" disabled={ocupado} onClick={() => void cambiar("cancelado")}>Sí, cancelar</Button>
          </div>
        ) : (
          <div className="mt-2 flex flex-wrap gap-2">
            {paso && (
              <Button variant="primary" size="large" type="button" disabled={ocupado} onClick={() => void cambiar(paso.estado)}>
                {ocupado ? <IconLoader2 className="size-5 animate-spin" /> : paso.boton}
              </Button>
            )}
            <Button variant="secondary" size="large" type="button" disabled={ocupado} onClick={() => setCancelando(true)} className="text-red-700">
              Cancelar pedido
            </Button>
          </div>
        )
      )}
    </div>
  );
}
