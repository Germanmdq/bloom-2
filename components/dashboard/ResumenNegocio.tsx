"use client";

import Link from "next/link";
import { IconCurrencyDollar, IconReceipt, IconTrendingUp, IconUsers } from "@tabler/icons-react";
import { rangoPeriodo, type Periodo } from "@/lib/fechas";
import { formatARS } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";

export type Resumen = {
  ventas: number;
  cantidad: number;
  cobrado: number;
  a_cuenta: number;
  sin_cobrar: number;
  abonos: number;
  web: { total: number; cantidad: number };
  local: { total: number; cantidad: number };
  medios: Array<{ medio: string; total: number }>;
  productos: Array<{ nombre: string; cantidad: number; total: number }>;
  adeudado: number;
  a_favor: number;
  deudores: number;
};

export async function leerResumen(periodo: Periodo): Promise<Resumen> {
  const { desde, hasta } = rangoPeriodo(periodo);
  const { data, error } = await createClient().rpc("resumen_ventas", { p_desde: desde.toISOString(), p_hasta: hasta.toISOString() });
  if (error) throw new Error(error.message);
  return data as Resumen;
}

export function SummaryCard({ title, amount, subtitle, icon: Icon, color, dark }: any) {
    const colors: any = {
        emerald: "bg-emerald-50 text-emerald-600",
        amber: "bg-amber-50 text-amber-600",
        red: "bg-red-50 text-red-600",
        black: "bg-white/10 text-white",
        "red-dark": "bg-red-500/10 text-red-400"
    };

    return (
        <div className={`${dark ? "bg-accent-600 text-white" : "bg-background-primary-default border border-border-table"} p-8 rounded-2xl shadow-sm relative overflow-hidden group`}>
            <div className={`w-12 h-12 rounded-2xl ${colors[color]} flex items-center justify-center mb-6 group-hover:scale-110 transition-transform`}>
                <Icon size={24} />
            </div>
            <p className={`text-xs font-semibold mb-1 ${dark ? "text-text-secondary" : "text-text-secondary"}`}>{title}</p>
            <h4 className="break-words text-3xl font-semibold tracking-tight">{formatARS(amount)}</h4>
            <p className={`text-xs font-semibold mt-2 ${dark ? "text-text-secondary" : "text-text-secondary"}`}>{subtitle}</p>
            {dark && <div className="absolute top-[-20%] right-[-10%] opacity-5"><Icon size={120} /></div>}
        </div>
    );
}


const PANEL = "rounded-2xl border border-border-table bg-background-primary-default p-5 shadow-sm md:rounded-2xl md:p-10";
const TITULO = "mb-4 text-xl font-semibold tracking-tight text-text-primary";

/** Ventas, cobrado y cuentas corrientes. Sale de resumen_ventas(): misma fuente que las fichas de clientes. */
export function ResumenNegocio({ resumen: r }: { resumen: Resumen }) {
  return (
    <>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
        <SummaryCard title="Vendido" amount={r.ventas} subtitle={`${r.cantidad} ventas`} icon={IconTrendingUp} color="emerald" />
        <SummaryCard
          title="Cobrado" amount={r.cobrado} icon={IconCurrencyDollar} color="emerald"
          subtitle={[`Abonos: ${formatARS(r.abonos)}`, r.sin_cobrar > 0 && `Falta cobrar: ${formatARS(r.sin_cobrar)}`].filter(Boolean).join(" · ")}
        />
        <SummaryCard title="A cuenta corriente" amount={r.a_cuenta} subtitle="Ventas cargadas a cuenta" icon={IconReceipt} color="amber" />
        <Link href="/dashboard/clientes">
          <SummaryCard title="Total adeudado" amount={r.adeudado} subtitle={`${r.deudores} clientes`} icon={IconUsers} color="amber" />
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className={PANEL}>
          <h3 className={TITULO}>Web y local</h3>
          {([["Web", r.web], ["Local", r.local]] as const).map(([nombre, d]) => (
            <p key={nombre} className="flex justify-between gap-3 py-2 text-lg">
              <span className="font-semibold text-text-secondary">{nombre} ({d.cantidad})</span>
              <span className="font-semibold text-text-primary">{formatARS(d.total)}</span>
            </p>
          ))}
        </div>
        <div className={PANEL}>
          <h3 className={TITULO}>Más vendidos</h3>
          {r.productos.length === 0 ? (
            <p className="text-base font-semibold text-text-secondary">Sin ventas en este período.</p>
          ) : (
            <ol>
              {r.productos.map((p) => (
                <li key={p.nombre} className="flex justify-between gap-3 py-1.5 text-lg">
                  <span className="min-w-0 break-words font-semibold text-text-secondary">{p.nombre}</span>
                  <span className="shrink-0 font-semibold text-text-primary">{Number(p.cantidad).toLocaleString("es-AR")}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </>
  );
}
