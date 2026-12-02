"use client";

import { usePathname } from "next/navigation";
import React, { useState } from "react";
import Image from "next/image";
import { usePWA } from "./PWAProvider";

export default function InstallPrompt() {
  const { isInstallable, isInstalled, isIOS, showBanner, promptInstall, dismissBanner } = usePWA();
  const [showIosGuide, setShowIosGuide] = useState(false);

  const pathname = usePathname();
  // Nunca en Ingresar, Mi cuenta ni el panel: solo en la carta y en "Mi pedido", y recién después del primer pedido.
  const lugar = pathname === "/" || pathname.startsWith("/menu") || pathname.startsWith("/mi-pedido");
  const yaPidio = typeof window !== "undefined" && (() => { try { return Boolean(localStorage.getItem("bloom_mi_pedido")); } catch { return false; } })();
  if (isInstalled || !lugar || !yaPidio) return null;
  if (!showBanner && !showIosGuide) return null;

  return (
    <aside
      aria-label="Instalar aplicación"
      className="fixed bottom-[calc(10.5rem+env(safe-area-inset-bottom))] left-4 right-4 sm:left-6 sm:right-auto sm:bottom-6 sm:max-w-md z-[90] animate-in fade-in slide-in-from-bottom-5 duration-300"
    >
      <div className="bg-accent-600 text-[#fffdf8] border border-border-table/35 rounded-2xl p-4 sm:p-5 shadow-dropdown backdrop-blur-xl">
        <div className="flex items-start gap-3.5">
          <div className="relative w-12 h-12 rounded-2xl overflow-hidden shrink-0 border border-border-table/40 bg-[#12221c] shadow-md">
            <Image
              src="/icons/icon-192x192.png"
              alt="Bloom App Icon"
              width={48}
              height={48}
              className="w-full h-full object-cover"
            />
          </div>

          <div className="flex-1 min-w-0 pt-0.5">
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-semibold text-white leading-tight truncate">
                Instalar Bloom Café
              </h4>
              <span className="text-xs bg-accent-100/20 text-accent-200 font-semibold px-2 py-0.5 rounded-full ">
                App
              </span>
            </div>
            <p className="text-xs text-white leading-snug mt-1">
              Accedé al menú más rápido, pedí sin demoras y usala sin conexión.
            </p>

            {/* Badges de beneficios */}
            <div className="flex flex-wrap gap-1.5 mt-2.5">
              <span className="text-xs bg-white/10 text-white px-2 py-0.5 rounded-md font-medium">
                ⚡ Abre al instante
              </span>
              <span className="text-xs bg-white/10 text-white px-2 py-0.5 rounded-md font-medium">
                📶 Modo sin conexión
              </span>
            </div>
          </div>

          <button
            onClick={dismissBanner}
            className="text-white hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors"
            aria-label="Cerrar aviso de instalación"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {showIosGuide ? (
          <div className="mt-4 pt-3.5 border-t border-border-table/20 text-xs text-[#eceae0] space-y-2">
            <div className="flex items-center gap-2 font-semibold text-white">
              <span>Paso 1:</span>
              <span>Toca el botón <strong>Compartir</strong></span>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-accent-200">
                <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/>
                <polyline points="16 6 12 2 8 6"/>
                <line x1="12" y1="2" x2="12" y2="15"/>
              </svg>
              <span>en Safari</span>
            </div>
            <div className="flex items-center gap-2 font-semibold text-white">
              <span>Paso 2:</span>
              <span>Elegí <strong>&quot;Añadir a pantalla de inicio&quot;</strong> 📲</span>
            </div>
            <div className="flex justify-end pt-1">
              <button
                onClick={() => setShowIosGuide(false)}
                className="text-xs text-accent-200 hover:text-white font-semibold"
              >
                Entendido
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-3.5 flex items-center justify-end gap-2 pt-2.5 border-t border-border-table/20">
            <button
              onClick={dismissBanner}
              className="text-xs text-white hover:text-white px-3 py-1.5 rounded-xl transition-colors font-medium"
            >
              Ahora no
            </button>
            {isIOS ? (
              <button
                onClick={() => setShowIosGuide(true)}
                className="text-xs font-semibold bg-accent-100 hover:bg-accent-200 text-text-primary px-4 py-2 rounded-xl transition-all shadow-md active:scale-95"
              >
                ¿Cómo instalar?
              </button>
            ) : (
              <button
                onClick={promptInstall}
                disabled={!isInstallable}
                className="text-xs font-semibold bg-accent-100 hover:bg-accent-200 text-text-primary px-4 py-2 rounded-xl transition-all shadow-md active:scale-95 disabled:opacity-50"
              >
                Instalar App
              </button>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
