"use client";

import { IconMinus, IconPlus, IconTrash } from "@tabler/icons-react";
import { cn } from "@/lib/utils";

const boton = "grid size-12 place-items-center rounded-full text-brand transition-colors hover:bg-line disabled:opacity-35";

/** Cantidad con botones de 48px. Con `removable`, en 1 el botón quita el producto. */
export function Quantity({ value, onMinus, onPlus, removable, name, className }: {
  value: number; onMinus: () => void; onPlus: () => void; removable?: boolean; name: string; className?: string;
}) {
  const quitar = removable && value <= 1;
  return (
    <div className={cn("inline-flex items-center rounded-full bg-sunken", className)}>
      <button type="button" className={boton} onClick={onMinus} disabled={!removable && value <= 1} aria-label={quitar ? `Quitar ${name}` : `Restar uno: ${name}`}>
        {quitar ? <IconTrash size={22} /> : <IconMinus size={22} />}
      </button>
      <span className="min-w-8 text-center text-lg font-bold tabular-nums" aria-live="polite">{value}</span>
      <button type="button" className={boton} onClick={onPlus} aria-label={`Sumar uno: ${name}`}><IconPlus size={22} /></button>
    </div>
  );
}
