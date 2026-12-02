"use client";

import { useState, useEffect } from "react";
import { Sidebar } from "@/components/dashboard/Sidebar";
import { MobileBottomNav } from "@/components/dashboard/MobileBottomNav";
import { IconLock, IconBackspace } from "@tabler/icons-react";
import { IconBell, IconMenu2, IconSearch } from "@tabler/icons-react";
import { usePathname } from "next/navigation";
import dynamic from "next/dynamic";
import { useQueryClient } from "@tanstack/react-query";
import type { ComparisonType } from "@/components/dashboard/SalesComparisonPanel";
import { useAvisoReservas } from "./useReservasPendientes";
import { PedidosSinTomar, PedidosWebProvider } from "./PedidosWeb";
import { AvisosDelSistema } from "./AvisosDelSistema";
import "@/app/dashboard/dashboard.css";

const SalesComparisonPanel = dynamic(() => import("@/components/dashboard/SalesComparisonPanel").then((m) => m.SalesComparisonPanel), { ssr: false });

export function DashboardClientLayout({
  children,
  role,
}: {
  children: React.ReactNode;
  role: string;
}) {
  // El rol ya lo verificó el servidor: el menú no vuelve a consultarlo.
  const queryClient = useQueryClient();
  useState(() => queryClient.setQueryData(["user_role"], role));
  useAvisoReservas();
  const [comparisonPanel, setComparisonPanel] = useState<ComparisonType | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const pathname = usePathname();
  const sectionTitle = tituloSeccion(pathname);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        window.dispatchEvent(new CustomEvent('bloom-close-all'));
        setComparisonPanel(null);
      }
      if (e.key !== "F1" && e.key !== "F2") return;
      if (document.querySelector('[data-ordersheet="active"]')) return;
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      e.preventDefault();
      const key = e.key.toLowerCase() as "f1" | "f2";
      const stored = localStorage.getItem(`bloom_${key}_action`) as ComparisonType | null;
      const action: ComparisonType = stored ?? (key === "f1" ? "yesterday" : "last_week");
      setComparisonPanel(action);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);



  return (
    <PedidosWebProvider>
    <div
      className="flex h-screen w-full overflow-hidden bg-background-secondary-default"
    >
      <div className="dashboard-scope flex h-screen w-full">
        <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
        <main className="relative h-full flex-1 overflow-y-auto">
          <header className="dashboard-header sticky top-0 z-20 flex h-16 items-center gap-3 border-b px-4 md:px-8">
            <button onClick={() => setSidebarOpen(true)} className="rounded-md p-2 text-text-secondary hover:bg-background-secondary-default md:hidden" aria-label="Abrir menú">
              <IconMenu2 size={20} />
            </button>
            <div className="hidden text-sm font-medium text-text-secondary sm:block">Panel / <span className="text-text-primary">{sectionTitle}</span></div>
            <div className="ml-auto hidden w-full max-w-xs items-center gap-2 rounded-md border border-border-table bg-background-primary-default px-3 py-2 text-sm text-text-secondary lg:flex">
              <IconSearch size={16} />
              <span>Buscar en Bloom...</span>
              <kbd className="ml-auto text-xs">⌘ K</kbd>
            </div>
            <button className="rounded-md p-2 text-text-secondary hover:bg-background-secondary-default" aria-label="Notificaciones"><IconBell size={19} /></button>
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-accent-600 text-xs font-semibold text-white">B</div>
          </header>
          <div className="mx-auto min-h-[calc(100%-4rem)] max-w-7xl p-4 pb-20 md:p-8 md:pb-8">
            <AvisosDelSistema />
            {children}
          </div>
        </main>
        <MobileBottomNav onMoreClick={() => setSidebarOpen(true)} />
      </div>
      <PedidosSinTomar />

      {comparisonPanel && (
        <SalesComparisonPanel comparisonType={comparisonPanel} onClose={() => setComparisonPanel(null)} />
      )}
    </div>
    </PedidosWebProvider>
  );
}

/** Nombre de cada pantalla en el encabezado ("Panel / Mesas"), siempre en castellano. */
const TITULOS: Record<string, string> = {
  pedidos: "Pedidos web", tables: "Mesas", reservations: "Reservas", orders: "Ventas", products: "Menú",
  "compras-y-stock": "Compras y stock", clientes: "Clientes", customers: "Clientes", staff: "Personal",
  reports: "Reporte diario", kitchen: "Cocina", whatsapp: "WhatsApp", qr: "QR de mesas", settings: "Ajustes",
  password: "Mi contraseña", inventory: "Inventario", "history-stock": "Historial de stock", empanadas: "Empanadas",
};
function tituloSeccion(pathname: string) {
  if (pathname === "/dashboard") return "Resumen";
  const partes = pathname.split("/").filter(Boolean).slice(1);
  for (let i = partes.length - 1; i >= 0; i--) if (TITULOS[partes[i]]) return TITULOS[partes[i]];
  const ultimo = partes.at(-1)?.replaceAll("-", " ") ?? "";
  return ultimo.charAt(0).toUpperCase() + ultimo.slice(1);
}
