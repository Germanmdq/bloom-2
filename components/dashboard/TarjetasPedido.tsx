"use client";

import { Button } from "@/components/base/buttons/button";
import { formatARS } from "@/lib/format";
import { ESTADO_LABEL, esDelivery, normalizarEstado, siguientePaso, type EstadoPedido } from "@/lib/orders/estados";
import { etiquetaPedido, numeroPedido } from "@/lib/orders/etiqueta";
import { IconChevronDown, IconLoader2, IconX } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { EditorPedido } from "./EditorPedido";
import { textoPago, usePedidosWeb, type PedidoWeb } from "./PedidosWeb";

const hora = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) : "");
const productos = (p: PedidoWeb) => (Array.isArray(p.items) ? p.items : []).filter((i) => !i?.is_meta && i?.id !== "meta-customer");
const puedeCobrar = (p: PedidoWeb) => !p.paid && !p.es_cc && !p.es_comanda && p.status !== "pending_payment" && p.status !== "cancelado";

/** Próxima acción de un pedido: el paso siguiente; entregado y sin cobrar, "Marcar cobrado". */
function proximaAccion(p: PedidoWeb) {
  const paso = p.status === "pending_payment" ? null : siguientePaso(p.status, esDelivery(p));
  if (paso) return { texto: paso.boton, estado: paso.estado as EstadoPedido };
  if (puedeCobrar(p)) return { texto: "Marcar cobrado", estado: null };
  return null;
}

function Chip({ children, tono }: { children: React.ReactNode; tono: "nuevo" | "neutro" | "ok" | "pendiente" }) {
  const clase = { nuevo: "bg-red-100 text-red-800", neutro: "bg-background-secondary-default text-text-primary", ok: "bg-emerald-100 text-emerald-800", pendiente: "bg-amber-100 text-amber-900" }[tono];
  return <span className={`whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-semibold ${clase}`}>{children}</span>;
}

function chips(p: PedidoWeb) {
  const estado = normalizarEstado(p.status) as EstadoPedido;
  const esperaPago = p.status === "pending_payment";
  const cobrado = p.paid || p.es_cc;
  return (
    <>
      <Chip tono={estado === "recibido" ? "nuevo" : "neutro"}>{esperaPago ? "Sin pagar" : ESTADO_LABEL[estado]}</Chip>
      <Chip tono={cobrado ? "ok" : "pendiente"}>{esperaPago ? "Mercado Pago" : p.es_comanda ? "En la mesa" : p.es_cc ? "A cuenta" : p.paid ? "Cobrado" : "Sin cobrar"}</Chip>
    </>
  );
}

/** Productos que se ven con la tarjeta cerrada; el resto, con "Ver todo". */
const VISIBLES = 2;

/** Lo que contiene el pedido, dentro de la tarjeta: los primeros productos y un desplegable con todos (y la nota). */
function ContenidoPedido({ pedido: p }: { pedido: PedidoWeb }) {
  const [abierto, setAbierto] = useState(false);
  const items = productos(p);
  const hayMas = items.length > VISIBLES || items.some((i) => i.observations || i.notes) || Boolean(p.payment_notes);
  const lista = abierto ? items : items.slice(0, VISIBLES);
  if (items.length === 0) return null;
  return (
    <div className="min-w-0" data-contenido-pedido>
      <ul className="space-y-0.5 text-base text-text-primary">
        {lista.map((i, n) => (
          <li key={n} className="min-w-0">
            <span className={abierto ? "break-words" : "block truncate"}>
              <span className="font-semibold">{Number(i.quantity) || 1}×</span> {i.name}
            </span>
            {abierto && (i.observations || i.notes) && <span className="block break-words text-sm text-amber-800">↳ {i.observations || i.notes}</span>}
          </li>
        ))}
      </ul>
      {abierto && p.payment_notes && <p className="mt-1 break-words rounded-lg bg-amber-50 px-2 py-1 text-sm text-amber-950">Nota: {p.payment_notes}</p>}
      {hayMas && (
        <button
          type="button"
          onClick={() => setAbierto((a) => !a)}
          aria-expanded={abierto}
          className="mt-1 inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-accent-700"
        >
          {abierto ? "Ocultar" : items.length > VISIBLES ? `Ver todo (${items.length} productos)` : "Ver detalle"}
          <IconChevronDown size={16} className={`transition-transform ${abierto ? "rotate-180" : ""}`} />
        </button>
      )}
    </div>
  );
}

/** Tarjeta: número, nombre y total; lo que contiene (desplegable); chips y la próxima acción. Alta como la de una mesa. */
export function PedidoWebCard({ pedido: p, activa, abrir }: { pedido: PedidoWeb; activa: boolean; abrir: (cobrar?: boolean) => void }) {
  const { cambiar, ocupado } = usePedidosWeb();
  const accion = proximaAccion(p);
  const nuevo = normalizarEstado(p.status) === "recibido";
  return (
    <article
      data-pedido={p.id}
      data-activa={activa}
      className={`flex h-full min-h-[150px] min-w-0 flex-col gap-2 rounded-xl border bg-background-primary-default p-3.5 shadow-xs transition-colors lg:min-h-[170px] ${
        activa ? "border-accent-700 ring-2 ring-accent-700" : nuevo ? "border-red-400" : "border-border-table"
      }`}
    >
      <button type="button" onClick={() => abrir()} aria-label={`Ver detalle de ${numeroPedido(p)} ${etiquetaPedido(p)}`} className="flex min-w-0 items-baseline justify-between gap-3 text-left">
        <span className="min-w-0 truncate text-base font-semibold text-text-primary">{numeroPedido(p)} · {etiquetaPedido(p)}</span>
        <span className="shrink-0 text-base font-semibold text-text-primary">{formatARS(p.total)}</span>
      </button>
      <ContenidoPedido pedido={p} />
      <div className="mt-auto flex min-w-0 items-center justify-between gap-2">
        <div onClick={() => abrir()} className="flex min-w-0 flex-1 cursor-pointer items-center gap-1">
          {chips(p)}
        </div>
        {accion && (
          <Button
            type="button"
            variant={nuevo || !accion.estado ? "primary" : "secondary"}
            size="large"
            disabled={ocupado === p.id}
            onClick={() => (accion.estado ? void cambiar(p, accion.estado) : abrir(true))}
            className="!h-10 !min-h-10 min-w-[112px] shrink-0 whitespace-nowrap !px-2 text-sm"
          >
            {ocupado === p.id ? <IconLoader2 className="size-5 animate-spin" /> : accion.texto}
          </Button>
        )}
      </div>
    </article>
  );
}

/** Historial: una línea por estado (el primero de cada uno, aunque venga repetido por nombres viejos) y las ediciones. */
function historial(p: PedidoWeb) {
  const primero = new Map<string, string>();
  for (const [e, h] of Object.entries(p.estados_hora ?? {})) {
    if (!h) continue;
    const n = normalizarEstado(e);
    if (!(n in ESTADO_LABEL)) continue;
    const ya = primero.get(n);
    if (!ya || h < ya) primero.set(n, h);
  }
  if (!primero.has("recibido")) primero.set("recibido", p.created_at);
  const filas = [...primero].map(([e, h]) => ({ texto: ESTADO_LABEL[e as EstadoPedido], h }));
  for (const ed of p.ediciones ?? []) if (ed?.en) filas.push({ texto: "Editado", h: ed.en });
  return filas.sort((a, b) => a.h.localeCompare(b.h));
}

function Seccion({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-text-secondary">{titulo}</h3>
      {children}
    </section>
  );
}

const MEDIOS = [["CASH", "Efectivo"], ["CARD", "Tarjeta"], ["BANK_TRANSFER", "Transferencia"], ["MERCADO_PAGO", "Mercado Pago"]] as const;

/** Detalle de un pedido: panel a la derecha en compu y tablet; hoja desde abajo en el celular. */
export function DetallePedido({ pedido: p, cerrar, enfocarCobro }: { pedido: PedidoWeb; cerrar: () => void; enfocarCobro: boolean }) {
  const { cambiar, cobrar, ocupado } = usePedidosWeb();
  const [cancelando, setCancelando] = useState(false);
  const [editando, setEditando] = useState(false);
  const espera = ocupado === p.id;
  const accion = proximaAccion(p);
  const items = productos(p);
  const dif = Number(p.diferencia_cobro) || 0;

  useEffect(() => setCancelando(false), [p.id]);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && !editando && cerrar();
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [cerrar, editando]);
  useEffect(() => {
    if (enfocarCobro) document.querySelector("[data-detalle-cobro]")?.scrollIntoView({ block: "nearest" });
  }, [enfocarCobro, p.id]);

  return (
    <>
      <div className="fixed inset-0 z-[190] bg-black/40 md:hidden" onClick={cerrar} aria-hidden />
      <aside
        role="dialog"
        aria-labelledby="detalle-titulo"
        data-detalle={p.id}
        className="fixed inset-x-0 bottom-0 z-[200] flex max-h-[88dvh] flex-col rounded-t-2xl bg-background-primary-default shadow-dropdown md:inset-y-0 md:left-auto md:[html[data-aviso-activo]_&]:top-[calc(var(--aviso-alto,0px)+16px)] md:right-0 md:max-h-none md:w-[336px] md:rounded-none md:border-l md:border-border-table xl:w-[440px]"
      >
        <div className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-border-table md:hidden" aria-hidden />
        <header className="flex shrink-0 items-start gap-3 border-b border-border-table px-5 pb-4 pt-3 md:pt-5">
          <div className="min-w-0 flex-1">
            <h2 id="detalle-titulo" className="break-words text-lg font-semibold text-text-primary">{numeroPedido(p)} · {etiquetaPedido(p)}</h2>
            <p className="mt-0.5 text-sm text-text-secondary">{hora(p.created_at)}</p>
            <p className="mt-2 text-3xl font-semibold text-text-primary">{formatARS(p.total)}</p>
          </div>
          <button type="button" onClick={cerrar} aria-label="Cerrar detalle" className="grid size-11 shrink-0 place-items-center rounded-xl text-text-secondary hover:bg-background-secondary-default">
            <IconX size={22} />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
          <Seccion titulo="Productos">
            <table className="w-full text-base">
              <tbody>
                {items.map((i, n) => (
                  <tr key={n} className="align-top">
                    <td className="w-10 py-1 pr-2 font-semibold text-text-primary">{Number(i.quantity) || 1}×</td>
                    <td className="py-1 pr-3 text-text-primary">
                      <span className="break-words">{i.name}</span>
                      {(i.observations || i.notes) && <span className="block text-sm text-amber-800">{i.observations || i.notes}</span>}
                    </td>
                    <td className="whitespace-nowrap py-1 text-right text-text-primary">{formatARS((Number(i.price) || 0) * (Number(i.quantity) || 1))}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-border-table font-semibold text-text-primary">
                  <td colSpan={2} className="pt-2">Total</td>
                  <td className="whitespace-nowrap pt-2 text-right">{formatARS(p.total)}</td>
                </tr>
              </tfoot>
            </table>
          </Seccion>

          {p.payment_notes && (
            <Seccion titulo="Nota">
              <p className="break-words text-base text-text-primary">{p.payment_notes}</p>
            </Seccion>
          )}

          {(esDelivery(p) && p.delivery_info) || p.customer_phone ? (
            <Seccion titulo={esDelivery(p) ? "Entrega" : "Contacto"}>
              {esDelivery(p) && p.delivery_info && <p className="break-words text-base text-text-primary">{p.delivery_info}</p>}
              {p.customer_phone && (
                <a href={`tel:${p.customer_phone}`} className="inline-flex min-h-11 items-center text-base font-semibold text-accent-700 underline">{p.customer_phone}</a>
              )}
            </Seccion>
          ) : null}

          <Seccion titulo="Pago">
            <p className="text-base text-text-primary" data-detalle-pago>{textoPago(p)}</p>
            {dif !== 0 && (
              <p className="rounded-lg bg-amber-100 px-2 py-1 text-sm font-semibold text-amber-950">
                Por la edición: {dif > 0 ? "falta cobrar" : "hay que devolver"} {formatARS(Math.abs(dif))}
              </p>
            )}
          </Seccion>

          {puedeCobrar(p) && (
            <Seccion titulo="¿Cómo pagó?">
              <div className="grid grid-cols-2 gap-2" data-detalle-cobro>
                {MEDIOS.map(([medio, label]) => (
                  <Button key={medio} disabled={espera} onClick={() => void cobrar(p, { payment_method: medio })} variant="secondary" size="large" type="button" className="!px-2 text-center">
                    {label}
                  </Button>
                ))}
              </div>
              {p.customer_id && (
                <Button disabled={espera} onClick={() => void cobrar(p, { cuenta_corriente: true })} variant="secondary" size="large" type="button" className="w-full">
                  A cuenta corriente
                </Button>
              )}
            </Seccion>
          )}

          <Seccion titulo="Historial">
            <ol className="space-y-1 text-base">
              {historial(p).map((f, n) => (
                <li key={n} className="flex justify-between gap-3">
                  <span className="text-text-primary">{f.texto}</span>
                  <span className="tabular-nums text-text-secondary">{hora(f.h)}</span>
                </li>
              ))}
            </ol>
          </Seccion>
        </div>

        <footer className="shrink-0 space-y-2 border-t border-border-table px-5 py-4">
          {cancelando ? (
            <div className="space-y-2 rounded-xl bg-red-50 p-3">
              <p className="text-base font-semibold text-red-800">¿Cancelar este pedido?</p>
              <div className="grid grid-cols-2 gap-2">
                <Button onClick={() => setCancelando(false)} variant="secondary" size="large" type="button">No</Button>
                <Button disabled={espera} onClick={() => void cambiar(p, "cancelado").then(() => setCancelando(false))} variant="danger" size="large" type="button">Sí, cancelar</Button>
              </div>
            </div>
          ) : (
            <>
              {accion?.estado && (
                <Button type="button" variant="primary" size="large" disabled={espera} onClick={() => void cambiar(p, accion.estado!)} className="w-full">
                  {espera ? <IconLoader2 className="size-5 animate-spin" /> : accion.texto}
                </Button>
              )}
              <div className="flex flex-wrap gap-2 [&>*]:flex-auto [&>*]:whitespace-nowrap">
                {p.status !== "cancelado" && (
                  <Button type="button" variant="secondary" size="large" onClick={() => setEditando(true)}>Editar pedido</Button>
                )}
                {(accion?.estado || p.status === "pending_payment") && (
                  <Button type="button" variant="secondary" size="large" onClick={() => setCancelando(true)} className="!text-red-700">Cancelar pedido</Button>
                )}
              </div>
            </>
          )}
        </footer>
      </aside>
      {editando && <EditorPedido pedido={p} cerrar={() => setEditando(false)} />}
    </>
  );
}
