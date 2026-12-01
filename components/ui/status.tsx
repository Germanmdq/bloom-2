"use client";

import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { cva, type VariantProps } from "class-variance-authority";
import { ESTADO_LABEL, normalizarEstado, type EstadoPedido } from "@/lib/orders/estados";
import { cn } from "@/lib/utils";

/**
 * Colores de estado, con un solo significado:
 * bad = impago o problema · warn = parcial o en curso · ok = pagado o listo.
 * Siempre con texto: nunca solo color.
 */
export const badgeVariants = cva("inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-base font-bold leading-none", {
  variants: {
    tone: {
      neutral: "bg-sunken text-ink",
      brand: "bg-brand-soft text-brand",
      gold: "bg-gold-soft text-gold-ink",
      ok: "bg-ok-soft text-ok",
      warn: "bg-warn-soft text-warn",
      bad: "bg-bad-soft text-bad",
    },
  },
  defaultVariants: { tone: "neutral" },
});

export type Tono = NonNullable<VariantProps<typeof badgeVariants>["tone"]>;

export function Badge({ tone, className, ...props }: React.ComponentProps<"span"> & { tone?: Tono }) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}

export const TONO_PEDIDO: Record<EstadoPedido, Tono> = {
  recibido: "warn",
  tomado: "warn",
  en_preparacion: "warn",
  listo: "ok",
  en_camino: "warn",
  entregado: "ok",
  cancelado: "bad",
};

/** Estado del pedido: se ve igual para el cliente, el panel, la cocina y las ventas. */
export function EstadoPedidoChip({ estado, className }: { estado: unknown; className?: string }) {
  const e = normalizarEstado(estado);
  const texto = e === "pending_payment" ? "Pago sin terminar" : ESTADO_LABEL[e] ?? String(estado);
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={e}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ duration: 0.15 }}
        className={cn(badgeVariants({ tone: e === "pending_payment" ? "neutral" : TONO_PEDIDO[e] ?? "neutral" }), className)}
      >
        {texto}
      </motion.span>
    </AnimatePresence>
  );
}

export type EstadoCobro = "impago" | "parcial" | "pagado";
export const COBRO: Record<EstadoCobro, { tone: Tono; label: string }> = {
  impago: { tone: "bad", label: "Impago" },
  parcial: { tone: "warn", label: "Pago parcial" },
  pagado: { tone: "ok", label: "Pagado" },
};

export function EstadoCobroChip({ estado, className }: { estado: EstadoCobro; className?: string }) {
  return <Badge tone={COBRO[estado].tone} className={className}>{COBRO[estado].label}</Badge>;
}
