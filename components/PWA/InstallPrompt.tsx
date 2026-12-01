"use client";

import React, { useState } from "react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { usePWA } from "./PWAProvider";

export default function InstallPrompt() {
  const { isInstallable, isInstalled, isIOS, showBanner, promptInstall, dismissBanner } = usePWA();
  const [showIosGuide, setShowIosGuide] = useState(false);

  // Si ya está instalada o no hay evento, no mostrar
  if (isInstalled) return null;
  if (!showBanner && !showIosGuide) return null;

  return (
    <aside
      aria-label="Instalar aplicación"
      className="fixed inset-x-4 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-[90] rounded-card border border-line bg-surface p-4 shadow-xl sm:left-auto sm:right-6 sm:w-96 lg:bottom-6"
    >
      <div className="flex items-center gap-3">
        <Image src="/icons/icon-192x192.png" alt="" width={56} height={56} className="rounded-control" />
        <div className="min-w-0">
          <p className="font-display text-xl font-bold">Tené Bloom a mano</p>
          <p className="text-base text-ink-soft">
            {showIosGuide ? "En Safari, tocá Compartir y después “Agregar a inicio”." : "Agregalo a la pantalla de inicio del teléfono."}
          </p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button size="sm" variant="soft" onClick={() => { setShowIosGuide(false); dismissBanner(); }}>{showIosGuide ? "Cerrar" : "Ahora no"}</Button>
        {showIosGuide ? (
          <Button size="sm" onClick={() => setShowIosGuide(false)}>Entendido</Button>
        ) : isIOS ? (
          <Button size="sm" onClick={() => setShowIosGuide(true)}>Cómo se hace</Button>
        ) : (
          <Button size="sm" onClick={promptInstall} disabled={!isInstallable}>Instalar</Button>
        )}
      </div>
    </aside>
  );
}
