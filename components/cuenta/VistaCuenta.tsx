"use client";

import { arsFormatter } from "@/lib/format";
import type { CuentaCliente, EstadoPagoCliente } from "@/lib/cuenta-cliente";

const money = (n: number) => arsFormatter.format(n);
const when = (iso: string) =>
  new Date(iso).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "America/Argentina/Buenos_Aires" });

const ESTADO: Record<EstadoPagoCliente, { label: string; className: string }> = {
  pagado: { label: "Pagado", className: "bg-emerald-100 text-emerald-800" },
  pendiente: { label: "Pendiente", className: "bg-[#ebe8d6] text-[#4b4e38]" },
  parcial: { label: "Pago parcial", className: "bg-[#ebe8d6] text-[#4b4e38]" },
  cancelado: { label: "Cancelado", className: "bg-neutral-200 text-neutral-700" },
};

/** Pedidos y cuenta corriente del cliente. Misma pantalla para el cliente y para "Ver como lo ve el cliente". */
export function VistaCuenta({ cuenta, pago }: { cuenta: CuentaCliente; pago?: React.ReactNode }) {
  return (
    <>
      <section className="glass-card p-5">
        <h2 className="mb-3 text-lg font-extrabold text-[#1a3028]">Mis pedidos</h2>
        {cuenta.orders.length === 0 ? (
          <p className="text-base font-medium text-[#5f5c46]">Todavía no hiciste pedidos.</p>
        ) : (
          <ul className="space-y-3">
            {cuenta.orders.map((o) => (
              <li key={o.id} className="rounded-2xl border border-[#c4b896]/50 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-lg font-extrabold text-[#1a3028]">{money(o.total)}</p>
                    <p className="text-sm font-medium text-[#5f5c46]">{when(o.createdAt)}{o.onAccount ? " · Cuenta corriente" : ""}</p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-sm font-bold ${ESTADO[o.paymentStatus].className}`}>{ESTADO[o.paymentStatus].label}</span>
                </div>
                {o.items.length > 0 && <p className="mt-2 text-base text-[#4b4e38]">{o.items.map((i) => `${i.quantity} × ${i.name}`).join(" · ")}</p>}
                {o.paymentStatus === "parcial" && (
                  <p className="mt-1 text-sm font-semibold text-[#5f5c46]">Pagado {money(o.paidAmount)} de {money(o.total)}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="glass-card p-5">
        <h2 className="text-lg font-extrabold text-[#1a3028]">Mi cuenta corriente</h2>
        <p className="mt-1 text-xl font-bold text-[#1a3028]">
          {cuenta.balance > 0 ? `Saldo pendiente: ${money(cuenta.balance)}` : cuenta.balance < 0 ? `Saldo a favor: ${money(-cuenta.balance)}` : "Sin saldo pendiente"}
        </p>
        {cuenta.balance > 0 && pago}
        {cuenta.movements.length > 0 && (
          <details className="mt-3">
            <summary className="min-h-[44px] cursor-pointer text-base font-bold leading-[44px] text-[#1a3028]">Ver movimientos</summary>
            <ul className="divide-y divide-[#c4b896]/40">
              {cuenta.movements.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-base font-semibold text-[#1a3028]">{m.detail}</p>
                    <p className="text-sm font-medium text-[#5f5c46]">{when(m.date)}</p>
                  </div>
                  <p className="shrink-0 text-base font-bold text-[#1a3028]">{m.type === "pago" ? "−" : "+"} {money(m.amount)}</p>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </>
  );
}
