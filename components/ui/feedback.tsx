import * as React from "react";
import { IconAlertTriangle, IconCircleCheck, IconInfoCircle, IconLoader2 } from "@tabler/icons-react";
import { cn } from "@/lib/utils";

const TONOS = {
  info: { clase: "bg-brand-soft text-brand", Icono: IconInfoCircle },
  ok: { clase: "bg-ok-soft text-ok", Icono: IconCircleCheck },
  warn: { clase: "bg-warn-soft text-warn", Icono: IconAlertTriangle },
  bad: { clase: "bg-bad-soft text-bad", Icono: IconAlertTriangle },
} as const;

/** Aviso dentro de la pantalla, con su acción si hace falta. */
export function Alert({ tone = "info", action, className, children, ...props }: Omit<React.ComponentProps<"div">, "title"> & {
  tone?: keyof typeof TONOS; action?: React.ReactNode;
}) {
  const { clase, Icono } = TONOS[tone];
  return (
    <div role={tone === "bad" ? "alert" : "status"} className={cn("flex flex-wrap items-center gap-3 rounded-control px-4 py-3 text-base font-semibold", clase, className)} {...props}>
      <Icono size={24} className="shrink-0" aria-hidden />
      <div className="min-w-0 flex-1 basis-48">{children}</div>
      {action}
    </div>
  );
}

export function EmptyState({ icon, title, description, children, className }: {
  icon?: React.ReactNode; title: string; description?: string; children?: React.ReactNode; className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center gap-2 rounded-card border border-line bg-surface px-6 py-10 text-center", className)}>
      {icon && <div className="mb-1 grid size-16 place-items-center rounded-full bg-gold-soft text-gold-ink" aria-hidden>{icon}</div>}
      <p className="font-display text-xl font-bold text-ink">{title}</p>
      {description && <p className="max-w-sm text-lg text-ink-soft">{description}</p>}
      {children && <div className="mt-3 w-full max-w-sm">{children}</div>}
    </div>
  );
}

export function Loading({ label = "Cargando…", full = false, className }: { label?: string; full?: boolean; className?: string }) {
  return (
    <div role="status" className={cn("flex flex-col items-center justify-center gap-3 py-14 text-lg font-semibold text-ink-soft", full && "min-h-[100dvh] bg-page", className)}>
      <IconLoader2 className="animate-spin text-brand" size={40} aria-hidden />
      {label}
    </div>
  );
}
