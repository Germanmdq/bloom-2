"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { IconLoader2, IconRefresh } from "@tabler/icons-react";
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

export const PERIODOS: Array<{ id: Periodo; label: string }> = [
  { id: "hoy", label: "Hoy" },
  { id: "semana", label: "Semana" },
  { id: "mes", label: "Mes" },
];

export async function leerResumen(periodo: Periodo): Promise<Resumen> {
  const { desde, hasta } = rangoPeriodo(periodo);
  const { data, error } = await createClient().rpc("resumen_ventas", { p_desde: desde.toISOString(), p_hasta: hasta.toISOString() });
  if (error) throw new Error(error.message);
  return data as Resumen;
}

const Dato = ({ titulo, valor, detalle, clase = "text-neutral-950" }: { titulo: string; valor: number; detalle?: string; clase?: string }) => (
  <div className="rounded-2xl bg-white p-4">
    <p className="text-base font-bold text-neutral-600">{titulo}</p>
    <p className={`text-2xl font-black ${clase}`}>{formatARS(valor)}</p>
    {detalle && <p className="text-base font-semibold text-neutral-600">{detalle}</p>}
  </div>
);

/** Números del negocio. Salen todos de resumen_ventas(): misma fuente que las cuentas corrientes. */
export function ResumenNegocio({ inicial = "hoy", periodo: controlado, onPeriodo }: { inicial?: Periodo; periodo?: Periodo; onPeriodo?: (p: Periodo) => void }) {
  const [interno, setInterno] = useState<Periodo>(inicial);
  const periodo = controlado ?? interno;
  const [totales, setTotales] = useState<Record<Periodo, Resumen> | null>(null);
  const [error, setError] = useState(false);
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const [hoy, semana, mes] = await Promise.all([leerResumen("hoy"), leerResumen("semana"), leerResumen("mes")]);
      setTotales({ hoy, semana, mes });
      setError(false);
    } catch {
      setError(true);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    void cargar();
    const t = setInterval(() => document.visibilityState === "visible" && void cargar(), 60_000);
    return () => clearInterval(t);
  }, [cargar]);

  if (!totales) {
    return error ? (
      <div className="rounded-2xl bg-red-100 p-4 text-base font-bold text-red-800">
        No se pudieron cargar los números.{" "}
        <button onClick={() => void cargar()} className="min-h-[44px] underline">Probar de nuevo</button>
      </div>
    ) : (
      <IconLoader2 className="mx-auto my-12 animate-spin text-neutral-500" size={36} />
    );
  }

  const r = totales[periodo];
  return (
    <section className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        {PERIODOS.map(({ id, label }) => (
          <button
            key={id}
            aria-pressed={periodo === id}
            onClick={() => { setInterno(id); onPeriodo?.(id); }}
            className={`min-h-[76px] rounded-2xl px-1 py-2 ${periodo === id ? "bg-[#1a3028] text-white" : "bg-white text-neutral-900"}`}
          >
            <span className="block text-base font-bold">{label}</span>
            <span className="block break-words text-base font-black sm:text-2xl">{formatARS(totales[id].ventas)}</span>
          </button>
        ))}
      </div>

      {error && <p className="rounded-2xl bg-amber-100 p-3 text-base font-bold text-amber-900">Sin conexión: estos números pueden estar atrasados.</p>}

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Dato titulo="Cobrado" valor={r.cobrado} detalle={`de ${r.cantidad} ventas`} clase="text-emerald-700" />
        <Dato titulo="A cuenta" valor={r.a_cuenta} detalle="ventas fiadas" clase="text-amber-700" />
        <Dato titulo="Abonos recibidos" valor={r.abonos} detalle="pagos de cuentas" clase="text-emerald-700" />
        <Link href="/dashboard/clientes">
          <Dato titulo="Total adeudado" valor={r.adeudado} detalle={`${r.deudores} clientes deben`} clase="text-red-700" />
        </Link>
      </div>
      {r.sin_cobrar > 0 && (
        <p className="rounded-2xl bg-red-50 p-3 text-base font-bold text-red-800">Sin cobrar y sin cuenta: {formatARS(r.sin_cobrar)}</p>
      )}
      {r.a_favor > 0 && <p className="px-1 text-base font-semibold text-neutral-600">Clientes con saldo a favor: {formatARS(r.a_favor)}</p>}

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-2xl bg-white p-4">
          <h2 className="mb-2 text-lg font-black text-neutral-950">Web y local</h2>
          {([["Web", r.web], ["Local", r.local]] as const).map(([nombre, d]) => (
            <p key={nombre} className="flex justify-between gap-3 py-1 text-lg">
              <span className="font-semibold text-neutral-700">{nombre} ({d.cantidad})</span>
              <span className="font-black text-neutral-950">{formatARS(d.total)}</span>
            </p>
          ))}
        </div>
        <div className="rounded-2xl bg-white p-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-lg font-black text-neutral-950">Más vendidos</h2>
            <button onClick={() => void cargar()} aria-label="Actualizar" className="grid h-11 w-11 place-items-center rounded-full text-neutral-600">
              <IconRefresh size={22} className={cargando ? "animate-spin" : ""} />
            </button>
          </div>
          {r.productos.length === 0 ? (
            <p className="text-base font-semibold text-neutral-600">Sin ventas en este período.</p>
          ) : (
            <ol>
              {r.productos.map((p) => (
                <li key={p.nombre} className="flex justify-between gap-3 py-1 text-lg">
                  <span className="min-w-0 break-words font-semibold text-neutral-700">{p.nombre}</span>
                  <span className="shrink-0 font-black text-neutral-950">{Number(p.cantidad).toLocaleString("es-AR")}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </section>
  );
}
