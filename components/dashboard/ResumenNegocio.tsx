"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { IconRefresh } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Card, CardTitle, Row, Stat } from "@/components/ui/card";
import { Choice } from "@/components/ui/choice";
import { Alert, Loading } from "@/components/ui/feedback";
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
      <Alert tone="bad" action={<Button size="sm" variant="outline" onClick={() => void cargar()}>Probar de nuevo</Button>}>
        No se pudieron cargar los números.
      </Alert>
    ) : (
      <Loading label="Cargando los números…" />
    );
  }

  const r = totales[periodo];
  return (
    <section className="space-y-3">
      <Choice
        label="Ventas por período"
        value={periodo}
        onChange={(id) => { setInterno(id); onPeriodo?.(id); }}
        options={PERIODOS.map(({ id, label }) => ({ id, label, detail: formatARS(totales[id].ventas) }))}
      />
      {error && <Alert tone="warn">Sin conexión: estos números pueden estar atrasados.</Alert>}

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat label="Cobrado" value={formatARS(r.cobrado)} detail={`${r.cantidad} ventas en total`} tone="ok" />
        <Stat label="A cuenta" value={formatARS(r.a_cuenta)} detail="Ventas fiadas" tone="warn" />
        <Stat label="Abonos" value={formatARS(r.abonos)} detail="Pagos de cuentas" tone="ok" />
        <Link href="/dashboard/clientes" className="rounded-card">
          <Stat label="Total adeudado" value={formatARS(r.adeudado)} detail={`Deben ${r.deudores} clientes`} tone="bad" />
        </Link>
      </div>
      {r.sin_cobrar > 0 && <Alert tone="bad">Sin cobrar y sin cargar a una cuenta: {formatARS(r.sin_cobrar)}</Alert>}
      {r.a_favor > 0 && <p className="px-1 text-base text-ink-soft">Clientes con saldo a favor: {formatARS(r.a_favor)}</p>}

      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <CardTitle>Web y local</CardTitle>
          <div className="mt-2">
            <Row label={`Web (${r.web.cantidad})`}>{formatARS(r.web.total)}</Row>
            <Row label={`Local (${r.local.cantidad})`}>{formatARS(r.local.total)}</Row>
          </div>
        </Card>
        <Card>
          <CardTitle>Más vendidos</CardTitle>
          <div className="mt-2">
            {r.productos.length === 0
              ? <p className="text-lg text-ink-soft">Todavía no hay ventas en este período.</p>
              : r.productos.map((p) => <Row key={p.nombre} label={p.nombre}>{Number(p.cantidad).toLocaleString("es-AR")}</Row>)}
          </div>
        </Card>
      </div>
      <Button size="sm" variant="ghost" onClick={() => void cargar()} disabled={cargando}>
        <IconRefresh size={22} className={cargando ? "animate-spin" : ""} /> Actualizar
      </Button>
    </section>
  );
}
