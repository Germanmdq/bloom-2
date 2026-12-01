"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { AnimatePresence, motion } from "framer-motion";
import { IconX } from "@tabler/icons-react";
import { cn } from "@/lib/utils";

/**
 * Modal único del sitio: sube desde abajo en el celular y va centrado en pantallas grandes.
 * Radix (base de shadcn/ui, MIT) maneja foco, Escape y lectores de pantalla.
 */
export function Sheet({ open, onClose, title, hideTitle, media, footer, className, children }: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** El título se lee igual con lectores de pantalla. */
  hideTitle?: boolean;
  /** Contenido pegado al borde superior (por ejemplo, la foto del producto). */
  media?: React.ReactNode;
  /** Acciones fijas abajo, siempre a la vista. */
  footer?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div
                className="fixed inset-0 z-[150] bg-brand/55"
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}
              />
            </Dialog.Overlay>
            <div className="pointer-events-none fixed inset-0 z-[160] flex items-end justify-center sm:items-center sm:p-6">
              <Dialog.Content asChild forceMount aria-describedby={undefined}>
                <motion.div
                  className={cn("pointer-events-auto relative flex max-h-[94dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-sheet bg-surface text-ink shadow-2xl outline-none sm:max-h-[88dvh] sm:rounded-sheet", className)}
                  initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 40 }}
                  transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
                >
                  <Dialog.Close
                    aria-label="Cerrar"
                    className="absolute right-3 top-3 z-20 grid size-12 place-items-center rounded-full border border-line bg-surface text-ink"
                  >
                    <IconX size={24} />
                  </Dialog.Close>
                  <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                    {media}
                    <Dialog.Title className={hideTitle ? "sr-only" : "px-5 pb-1 pr-16 pt-5 font-display text-2xl font-bold"}>{title}</Dialog.Title>
                    <div className={cn("p-5", !hideTitle && "pt-3")}>{children}</div>
                  </div>
                  {footer && <div className="border-t border-line bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</div>}
                </motion.div>
              </Dialog.Content>
            </div>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}
