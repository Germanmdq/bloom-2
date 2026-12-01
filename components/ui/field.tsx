import * as React from "react";
import { cn } from "@/lib/utils";

export const controlClass =
  "min-h-14 w-full rounded-control border-2 border-line-strong bg-surface px-4 text-lg font-medium text-ink outline-none transition-colors placeholder:font-normal placeholder:text-ink-soft focus:border-brand focus:ring-4 focus:ring-gold/35 disabled:opacity-60 aria-invalid:border-bad";

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return <input className={cn(controlClass, className)} {...props} />;
}

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return <textarea className={cn(controlClass, "py-3", className)} {...props} />;
}

export function Select({ className, ...props }: React.ComponentProps<"select">) {
  return <select className={cn(controlClass, className)} {...props} />;
}

/** Etiqueta + campo + ayuda o error. El campo va adentro del label. */
export function Field({ label, hint, error, className, children }: {
  label: React.ReactNode; hint?: React.ReactNode; error?: React.ReactNode; className?: string; children: React.ReactNode;
}) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1.5 block text-base font-bold text-ink">{label}</span>
      {children}
      {error ? (
        <span role="alert" className="mt-1.5 block text-base font-semibold text-bad">{error}</span>
      ) : hint ? (
        <span className="mt-1.5 block text-base text-ink-soft">{hint}</span>
      ) : null}
    </label>
  );
}
