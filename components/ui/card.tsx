import * as React from "react";
import { cn } from "@/lib/utils";

export function Card({ className, ...props }: React.ComponentProps<"section">) {
  return <section className={cn("rounded-card border border-line bg-surface p-5", className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.ComponentProps<"h2">) {
  return <h2 className={cn("text-xl font-bold text-ink", className)} {...props} />;
}

/** Encabezado de pantalla: título a la izquierda, acciones a la derecha (abajo en celular). */
export function PageHeader({ title, description, children, className }: {
  title: React.ReactNode; description?: React.ReactNode; children?: React.ReactNode; className?: string;
}) {
  return (
    <header className={cn("mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between", className)}>
      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-ink md:text-3xl">{title}</h1>
        {description && <p className="mt-0.5 text-base text-ink-soft">{description}</p>}
      </div>
      {children && <div className="flex shrink-0 flex-wrap gap-2">{children}</div>}
    </header>
  );
}

/** Lista con separadores dentro de una tarjeta. */
export function List({ className, ...props }: React.ComponentProps<"ul">) {
  return <ul className={cn("divide-y divide-line overflow-hidden rounded-card border border-line bg-surface", className)} {...props} />;
}

/** Renglón "etiqueta … valor", para totales y resúmenes. */
export function Row({ label, children, strong, className }: {
  label: React.ReactNode; children: React.ReactNode; strong?: boolean; className?: string;
}) {
  return (
    <p className={cn("flex items-baseline justify-between gap-4 py-1.5 text-lg", strong && "mt-2 border-t border-line pt-3 text-xl", className)}>
      <span className={cn("min-w-0 break-words", strong ? "font-bold text-ink" : "text-ink-soft")}>{label}</span>
      <span className="shrink-0 font-bold tabular-nums text-ink">{children}</span>
    </p>
  );
}

/** Número importante con su título. */
export function Stat({ label, value, detail, tone = "ink", className }: {
  label: string; value: React.ReactNode; detail?: React.ReactNode; tone?: "ink" | "ok" | "warn" | "bad"; className?: string;
}) {
  const color = { ink: "text-ink", ok: "text-ok", warn: "text-warn", bad: "text-bad" }[tone];
  return (
    <div className={cn("h-full rounded-card border border-line bg-surface p-4", className)}>
      <p className="text-base font-semibold text-ink-soft">{label}</p>
      <p className={cn("mt-0.5 break-words font-display text-2xl font-bold tabular-nums", color)}>{value}</p>
      {detail && <p className="text-base text-ink-soft">{detail}</p>}
    </div>
  );
}

/** Tabla con scroll propio: la página nunca se corre de costado. */
export function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <div className="overflow-x-auto rounded-card border border-line bg-surface">
      <table className={cn("w-full text-left text-base [&_td]:border-t [&_td]:border-line [&_td]:px-4 [&_td]:py-3 [&_th]:px-4 [&_th]:py-3 [&_th]:font-bold [&_th]:text-ink-soft", className)} {...props} />
    </div>
  );
}
