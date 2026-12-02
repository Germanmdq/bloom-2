"use client";

import { useEffect, useState } from "react";
import { PESTANA_CLAVE as CLAVE, PESTANA_NOMBRE as NOMBRE, pestanaDe, type Pestana } from "@/lib/orders/pestana";
import { usePedidosWeb } from "./PedidosWeb";

export { irAPestana, pestanaDe, type Pestana } from "@/lib/orders/pestana";

/** Recuerda la última pestaña elegida. `?pestana=` (desde el aviso de pedido nuevo) manda. */
export function usePestana(): [Pestana, (p: Pestana) => void] {
  const [pestana, setPestana] = useState<Pestana>("salon");
  useEffect(() => {
    const leer = () => {
      const url = new URLSearchParams(window.location.search).get("pestana");
      let guardada: string | null = null;
      try { guardada = localStorage.getItem(CLAVE); } catch {}
      const v = (url ?? guardada) as Pestana | null;
      if (v && v in NOMBRE) setPestana(v);
    };
    leer();
    // Al aceptar un pedido desde el aviso manda lo guardado (la dirección puede no haberse actualizado todavía).
    const desdeAviso = () => {
      let v: string | null = null;
      try { v = localStorage.getItem(CLAVE); } catch {}
      if (v && v in NOMBRE) setPestana(v as Pestana);
    };
    window.addEventListener("bloom-pestana", desdeAviso);
    return () => window.removeEventListener("bloom-pestana", desdeAviso);
  }, []);
  const elegir = (p: Pestana) => {
    setPestana(p);
    try { localStorage.setItem(CLAVE, p); } catch {}
    const u = new URL(window.location.href);
    u.searchParams.set("pestana", p);
    window.history.replaceState(window.history.state, "", u.pathname + u.search);
  };
  return [pestana, elegir];
}

/** Tres pestañas grandes: Salón · Retiro · Delivery, con pedidos activos y nuevos sin aceptar (en rojo). */
export function PestanasPedidos({ valor, onCambio, mesasOcupadas = 0 }: { valor: Pestana; onCambio: (p: Pestana) => void; mesasOcupadas?: number }) {
  const { pedidos, sinTomar } = usePedidosWeb();
  const activos = (t: Pestana) => pedidos.filter((p) => pestanaDe(p) === t).length + (t === "salon" ? mesasOcupadas : 0);
  const nuevos = (t: Pestana) => sinTomar.filter((p) => pestanaDe(p) === t).length;
  return (
    <div role="tablist" aria-label="Tipo de pedido" className="mb-5 grid grid-cols-3 gap-2">
      {(Object.keys(NOMBRE) as Pestana[]).map((t) => {
        const sel = valor === t;
        return (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={sel}
            data-pestana={t}
            onClick={() => onCambio(t)}
            className={`relative flex min-h-14 items-center justify-center gap-2 rounded-xl border px-2 text-lg font-semibold transition-colors ${
              sel ? "border-accent-600 bg-accent-600 text-white shadow-xs" : "border-border-button-default bg-background-primary-default text-text-primary hover:bg-background-primary-hover"
            }`}
          >
            {NOMBRE[t]}
            <span className={`grid min-w-7 place-items-center rounded-full px-1.5 text-sm ${sel ? "bg-white/20 text-white" : "bg-background-secondary-default text-text-secondary"}`} aria-label={`${activos(t)} activos`}>
              {activos(t)}
            </span>
            {nuevos(t) > 0 && (
              <span className="absolute -right-1.5 -top-2 grid min-w-6 place-items-center rounded-full bg-red-600 px-1.5 text-sm font-semibold text-white" aria-label={`${nuevos(t)} sin aceptar`}>
                {nuevos(t)}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
