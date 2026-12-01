"use client";

import Image from "next/image";
import { useState } from "react";
import { IconCoffee } from "@tabler/icons-react";
import { cn } from "@/lib/utils";

/** Foto que llena su marco. Si falta o falla, muestra una placa de la marca con el nombre. */
export function ProductImage({ src, name, sizes, priority, className }: {
  src?: string | null; name: string; sizes: string; priority?: boolean; className?: string;
}) {
  const [fallo, setFallo] = useState<string | null>(null);
  const hayFoto = Boolean(src) && fallo !== src;
  return (
    <div className={cn("relative overflow-hidden bg-gold-soft", className)}>
      {hayFoto ? (
        <Image src={src!} alt={name} fill sizes={sizes} priority={priority} className="object-cover" onError={() => setFallo(src!)} />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-brand" aria-hidden>
          <IconCoffee size={44} stroke={1.4} className="text-gold-ink" />
          <span className="line-clamp-2 max-w-full font-display text-lg font-bold leading-tight">{name}</span>
        </div>
      )}
    </div>
  );
}
