"use client";

import { useState } from "react";
import { arsFormatter } from "@/lib/format";
import type { CuentaCliente } from "@/lib/cuenta-cliente";
import { ESTADO_LABEL, esActivo, mensajeCliente, pasosPedido } from "@/lib/orders/estados";
import type { PedidoCliente } from "@/lib/orders/para-cliente";

const ZONA = "America/Argentina/Buenos_Aires";
const money = (n: number) => arsFormatter.format(n);
const fecha = (iso: string) => new Date(iso).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", timeZone: ZONA });
const hora = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", timeZone: ZONA }) : "");

const TITULO = "text-base font-semibold text-text-primary";
const ENLACE = "min-h-[44px] text-sm font-semibold text-text-primary underline underline-offset-4";

function EnCurso({ pedido }: { pedido: PedidoCliente }) {
  const pasos = pasosPedido(pedido.delivery);
  const actual = pasos.indexOf(pedido.estado);
  return (
    <section className="rounded-2xl bg-accent-700 p-4 text-white" aria-live="polite" data-estado={pedido.estado}>
      <p className="text-sm font-semibold">
        Pedido en curso{pedido.numero ? ` · #${pedido.numero}` : ""}{pedido.mesa ? ` · Mesa ${pedido.mesa}` : ""}
      </p>
      <p className="mt-0.5 text-2xl font-semibold leading-tight">{mensajeCliente(pedido.estado, pedido.delivery)}</p>
      <ol className="mt-3 grid grid-cols-5 gap-1">
        {pasos.map((p, i) => (
          <li key={p} aria-current={i === actual ? "step" : undefined} className={`text-xs leading-tight ${i <= actual ? "font-semibold" : "opacity-60"}`}>
            <span className={`mb-1 block h-1.5 rounded-full ${i <= actual ? "bg-white" : "bg-white/25"}`} />
            {ESTADO_LABEL[p]}
            <span className="block">{i <= actual ? hora(pedido.horas[p] ?? (i === 0 ? pedido.creado : undefined)) : ""}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * "Mi cuenta" en cards. Es la misma pantalla para el cliente y para "Ver como lo ve el cliente".
 * `datos` y `pago` los agrega solo el cliente; el personal la ve en modo lectura.
 */
export function VistaCuenta({ cuenta, activo, pago, datos }: {
  cuenta: CuentaCliente;
  activo: PedidoCliente | null;
  pago?: React.ReactNode;
  datos?: React.ReactNode;
}) {
  const [todos, setTodos] = useState(false);
  const pedidos = todos ? cuenta.orders : cuenta.orders.slice(0, 3);
  const { profile } = cuenta;

  return (
    <div className="space-y-3">
      {activo && esActivo(activo.estado) && <EnCurso pedido={activo} />}

      <section className="glass-card p-4" data-loyalty>
        <div className="flex items-center justify-between gap-2">
          <h2 className={TITULO}>☕ Tu café gratis</h2>
          <span className="text-sm font-semibold text-text-secondary">{cuenta.loyalty.progreso} / 10</span>
        </div>
        {cuenta.loyalty.tieneGratis ? (
          <p className="mt-1 text-base font-semibold text-emerald-700">
            ¡Tenés {cuenta.loyalty.disponibles === 1 ? "1 café gratis" : `${cuenta.loyalty.disponibles} cafés gratis`}! Se descuenta solo en tu próximo pedido con café.
          </p>
        ) : (
          <p className="mt-1 text-base font-medium text-text-secondary">
            Te {cuenta.loyalty.faltan === 1 ? "falta" : "faltan"}{" "}
            <span className="font-semibold text-text-primary">{cuenta.loyalty.faltan}</span>{" "}
            {cuenta.loyalty.faltan === 1 ? "café" : "cafés"} para tu café gratis.
          </p>
        )}
        <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-black/10">
          <div
            className="h-full rounded-full bg-emerald-600 transition-all"
            style={{ width: `${Math.min(100, (cuenta.loyalty.progreso / 10) * 100)}%` }}
          />
        </div>
      </section>

      <section className="glass-card p-4">
        <h2 className={TITULO}>Mis pedidos</h2>
        {pedidos.length === 0 ? (
          <p className="mt-1 text-base font-medium text-text-secondary">Todavía no hiciste pedidos.</p>
        ) : (
          <ul className="divide-y divide-border-table">
            {pedidos.map((o) => (
              <li key={o.id} data-pedido={o.id} className="py-2">
                <div className="flex items-center justify-between gap-2 text-base">
                  <span className="font-medium text-text-secondary">{fecha(o.createdAt)}</span>
                  <span className="font-semibold text-text-primary">{money(o.total)}</span>
                  <span className="text-right font-semibold text-text-primary">{o.estado === "pending_payment" ? "Pago sin terminar" : ESTADO_LABEL[o.estado]}</span>
                </div>
                {todos && o.items.length > 0 && (
                  <p className="mt-1 text-sm font-medium text-text-secondary">{o.items.map((i) => `${i.quantity}× ${i.name}`).join(" · ")}</p>
                )}
              </li>
            ))}
          </ul>
        )}
        {cuenta.orders.length > 0 && (
          <button type="button" onClick={() => setTodos((v) => !v)} className={ENLACE}>{todos ? "Ver menos" : "Ver todos"}</button>
        )}
      </section>

      {/* Si no debe nada, no se muestra nada de la cuenta corriente. Mismo saldo que el panel (profiles.balance). */}
      {cuenta.balance > 0 && (
        <section className="glass-card p-4" data-saldo>
          <h2 className={TITULO}>Mi cuenta corriente</h2>
          <p className="mt-0.5 text-xl font-semibold text-text-primary">Tenés un saldo de {money(cuenta.balance)}</p>
          <details>
            <summary className={`${ENLACE} cursor-pointer leading-[44px]`}>Ver detalle</summary>
            {pago}
            <ul className="divide-y divide-border-table">
              {cuenta.movements.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-3 py-2 text-base">
                  <span className="font-medium text-text-secondary">{fecha(m.date)}</span>
                  <span className="min-w-0 flex-1 font-semibold text-text-primary">{m.type === "pago" ? "Pago" : "Pedido a cuenta"}</span>
                  <span className="shrink-0 font-semibold text-text-primary">{m.type === "pago" ? "−" : "+"} {money(m.amount)}</span>
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}

      <section className="glass-card p-4">
        <h2 className={TITULO}>Mis datos</h2>
        {datos ?? <DatosCliente profile={profile} />}
      </section>
    </div>
  );
}

export function DatosCliente({ profile }: { profile: CuentaCliente["profile"] }) {
  return (
    <div className="text-base font-semibold leading-snug text-text-primary">
      <p>{profile.fullName || "Sin nombre"} · {profile.phoneFormatted || "Sin teléfono"}</p>
      <p className="text-text-secondary">{profile.address || "Sin dirección"}</p>
    </div>
  );
}
