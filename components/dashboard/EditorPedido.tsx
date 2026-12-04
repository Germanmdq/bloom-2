"use client";

import { Button } from "@/components/base/buttons/button";
import { formatARS } from "@/lib/format";
import { esDelivery } from "@/lib/orders/estados";
import { numeroPedido, etiquetaPedido } from "@/lib/orders/etiqueta";
import { createClient } from "@/lib/supabase/client";
import { IconLoader2, IconMinus, IconPlus, IconTrash, IconX } from "@tabler/icons-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { usePedidosWeb, type PedidoWeb } from "./PedidosWeb";

type Linea = { id: string; name: string; price: number; quantity: number; notes?: string; gratis?: boolean };
/** Clave de una línea: un café gratis va aparte de las unidades pagas del mismo producto. */
const clave = (l: { id: string; gratis?: boolean }) => (l.gratis ? `${l.id}:gratis` : l.id);
const MEDIOS: Array<[string, string]> = [["CASH", "Efectivo"], ["CARD", "Tarjeta"], ["BANK_TRANSFER", "Transferencia"], ["MERCADO_PAGO", "Mercado Pago"]];
const campo = "min-h-12 w-full rounded-xl border border-border-table bg-background-primary-default px-3 text-base text-text-primary";

/** Editar un pedido: productos, cantidades, nota, medio de pago y dirección. El total lo recalcula la base. */
export function EditorPedido({ pedido: p, cerrar }: { pedido: PedidoWeb; cerrar: () => void }) {
  const { recargar } = usePedidosWeb();
  const [supabase] = useState(() => createClient());
  const [lineas, setLineas] = useState<Linea[]>(() =>
    (Array.isArray(p.items) ? p.items : [])
      .filter((i: any) => !i?.is_meta && i?.id !== "meta-customer")
      .map((i: any) => ({ id: String(i.id), name: i.name, price: Number(i.price) || 0, quantity: Number(i.quantity) || 1, notes: i.notes || i.observations, ...(i.gratis ? { gratis: true } : {}) })),
  );
  const [nota, setNota] = useState(p.payment_notes ?? "");
  const [medio, setMedio] = useState(p.payment_method ?? "");
  const [direccion, setDireccion] = useState(p.delivery_info ?? "");
  const [busca, setBusca] = useState("");
  const [encontrados, setEncontrados] = useState<Array<{ id: string; name: string; price: number }>>([]);
  const [guardando, setGuardando] = useState(false);
  const [confirmar, setConfirmar] = useState(false);

  useEffect(() => {
    const q = busca.trim();
    if (q.length < 2) return setEncontrados([]);
    const t = setTimeout(async () => {
      const { data } = await supabase.from("products").select("id, name, price").ilike("name", `%${q}%`).order("name").limit(8);
      setEncontrados((data ?? []).map((x: any) => ({ id: x.id, name: x.name, price: Number(x.price) || 0 })));
    }, 250);
    return () => clearTimeout(t);
  }, [busca, supabase]);

  const total = useMemo(() => lineas.reduce((s, l) => s + l.price * l.quantity, 0), [lineas]);
  const descuento = Math.max(0, (Array.isArray(p.items) ? p.items : []).reduce((s: number, i: any) => (!i?.is_meta && i?.id !== "meta-customer" ? s + (Number(i.price) || 0) * (Number(i.quantity) || 1) : s), 0) - Number(p.total));
  const nuevoTotal = Math.max(0, total - descuento);
  const dif = nuevoTotal - Number(p.total);
  const cobrado = p.paid && !p.es_cc;

  const cantidad = (k: string, d: number) => setLineas((ls) => ls.map((l) => (clave(l) === k ? { ...l, quantity: Math.max(1, l.quantity + d) } : l)));
  const quitar = (k: string) => setLineas((ls) => ls.filter((l) => clave(l) !== k));
  const agregar = (x: { id: string; name: string; price: number }) => {
    setLineas((ls) => (ls.some((l) => clave(l) === x.id) ? ls.map((l) => (clave(l) === x.id ? { ...l, quantity: l.quantity + 1 } : l)) : [...ls, { ...x, quantity: 1 }]));
    setBusca("");
  };

  const guardar = async () => {
    if (lineas.length === 0) return toast.error("El pedido tiene que tener al menos un producto.");
    if (cobrado && dif !== 0 && !confirmar) return setConfirmar(true);
    setGuardando(true);
    try {
      const res = await fetch("/api/orders/editar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: p.id,
          items: lineas.map((l) => ({ id: l.id, quantity: l.quantity, notes: l.notes ?? "", ...(l.gratis ? { gratis: true } : {}) })),
          nota,
          medio: medio || null,
          direccion: esDelivery(p) ? direccion : null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error ?? "No se pudo guardar el pedido.");
      const d = Number(json.diferencia) || 0;
      toast.success(json.cobrado && d ? `Pedido editado. ${d > 0 ? "Falta cobrar" : "Hay que devolver"} ${formatARS(Math.abs(d))}` : "Pedido editado");
      await recargar().catch(() => {});
      cerrar();
    } catch {
      toast.error("Sin conexión. Probá de nuevo.");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[250] flex items-end justify-center bg-black/40 sm:items-center sm:p-6" data-editor={p.id}>
      <div role="dialog" aria-modal="true" aria-labelledby="editor-titulo" className="flex max-h-[95dvh] w-full max-w-[560px] flex-col overflow-hidden rounded-t-2xl bg-background-primary-default shadow-dropdown sm:rounded-2xl">
        <div className="flex items-center gap-2 border-b border-border-table px-4 py-3">
          <p id="editor-titulo" className="flex-1 truncate text-lg font-semibold text-text-primary">Editar {numeroPedido(p)} · {etiquetaPedido(p)}</p>
          <button type="button" onClick={cerrar} aria-label="Cerrar" className="grid size-11 place-items-center rounded-xl text-text-secondary"><IconX size={22} /></button>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3">
          <ul className="space-y-2">
            {lineas.map((l) => (
              <li key={clave(l)} className="flex items-center gap-2" data-linea={l.name}>
                <span className="min-w-0 flex-1 break-words text-base text-text-primary">{l.name}<span className="block text-sm text-text-secondary">{l.gratis ? "☕ Gratis" : formatARS(l.price)}</span></span>
                <button type="button" aria-label={`Uno menos de ${l.name}`} onClick={() => cantidad(clave(l), -1)} className="grid size-11 place-items-center rounded-xl bg-background-secondary-default"><IconMinus size={18} /></button>
                <span className="w-7 text-center text-base font-semibold text-text-primary">{l.quantity}</span>
                <button type="button" aria-label={`Uno más de ${l.name}`} onClick={() => cantidad(clave(l), 1)} className="grid size-11 place-items-center rounded-xl bg-background-secondary-default"><IconPlus size={18} /></button>
                <button type="button" aria-label={`Quitar ${l.name}`} onClick={() => quitar(clave(l))} className="grid size-11 place-items-center rounded-xl text-red-700"><IconTrash size={18} /></button>
              </li>
            ))}
          </ul>
          <div>
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Agregar producto…" aria-label="Buscar producto para agregar" className={campo} />
            {encontrados.length > 0 && (
              <ul className="mt-1 overflow-hidden rounded-xl border border-border-table">
                {encontrados.map((x) => (
                  <li key={x.id}>
                    <button type="button" onClick={() => agregar(x)} className="flex min-h-11 w-full items-center justify-between gap-2 px-3 text-left text-base hover:bg-background-secondary-default">
                      <span className="text-text-primary">{x.name}</span><span className="text-text-secondary">{formatARS(x.price)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <label className="block text-sm font-semibold text-text-secondary">Nota
            <textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={2} maxLength={500} className={`${campo} mt-1 py-2`} />
          </label>
          <label className="block text-sm font-semibold text-text-secondary">Medio de pago
            <select value={medio} onChange={(e) => setMedio(e.target.value)} className={`${campo} mt-1`}>
              {!medio && <option value="">Sin elegir</option>}
              {MEDIOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
              {medio && !MEDIOS.some(([v]) => v === medio) && <option value={medio}>{medio}</option>}
            </select>
          </label>
          {esDelivery(p) && (
            <label className="block text-sm font-semibold text-text-secondary">Dirección
              <input value={direccion} onChange={(e) => setDireccion(e.target.value)} maxLength={300} className={`${campo} mt-1`} />
            </label>
          )}
        </div>
        <div className="space-y-2 border-t border-border-table px-4 py-3">
          <p className="flex justify-between text-lg font-semibold text-text-primary">
            <span>Total</span><span data-editor-total>{formatARS(nuevoTotal)}</span>
          </p>
          {confirmar && (
            <p className="rounded-xl bg-amber-100 p-2 text-base font-semibold text-amber-950" role="alert">
              Este pedido ya está cobrado. {dif > 0 ? `Falta cobrar ${formatARS(dif)}` : `Hay que devolver ${formatARS(-dif)}`}: queda anotado en el pedido. ¿Guardar igual?
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="secondary" size="large" onClick={cerrar}>Cancelar</Button>
            <Button type="button" variant="primary" size="large" disabled={guardando} onClick={() => void guardar()}>
              {guardando ? <IconLoader2 className="size-5 animate-spin" /> : confirmar ? "Sí, guardar" : "Guardar cambios"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
