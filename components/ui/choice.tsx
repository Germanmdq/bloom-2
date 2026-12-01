"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/** Elegir una opción entre pocas (períodos, medios de pago, modalidad). */
export function Choice<T extends string>({ label, options, value, onChange, columns = options.length, className }: {
  label: string;
  options: ReadonlyArray<{ id: T; label: React.ReactNode; icon?: React.ReactNode; detail?: React.ReactNode }>;
  value: T | null;
  onChange: (id: T) => void;
  columns?: number;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("grid gap-2", className)} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {options.map((o) => {
        const activo = value === o.id;
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={activo}
            onClick={() => onChange(o.id)}
            className={cn(
              "flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-control border-2 px-2 py-2 text-center text-base font-bold leading-tight transition-colors duration-150",
              activo ? "border-brand bg-brand text-cream" : "border-line bg-surface text-ink hover:border-line-strong",
            )}
          >
            {o.icon}
            <span className="max-w-full break-words">{o.label}</span>
            {o.detail && <span className="max-w-full break-words tabular-nums">{o.detail}</span>}
          </button>
        );
      })}
    </div>
  );
}
