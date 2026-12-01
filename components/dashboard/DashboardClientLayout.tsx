"use client";

import { useState, useEffect } from "react";
import { Sidebar } from "@/components/dashboard/Sidebar";
import { MobileBottomNav } from "@/components/dashboard/MobileBottomNav";
import { IconCoffee } from "@tabler/icons-react";
import { motion } from "framer-motion";
import { usePathname } from "next/navigation";
import { SalesComparisonPanel, ComparisonType } from "@/components/dashboard/SalesComparisonPanel";
import { PedidosSinTomar, PedidosWebProvider } from "./PedidosWeb";
import { LowStockBanner } from "./LowStockBanner";

export function DashboardClientLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [comparisonPanel, setComparisonPanel] = useState<ComparisonType | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const pathname = usePathname();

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
      className="flex h-[100dvh] w-full overflow-hidden bg-page"
    >
      <div className="flex h-full w-full">
        <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
        <main className="relative h-full flex-1 overflow-y-auto">
          <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-line bg-surface px-4 md:hidden">
            <span className="grid size-9 place-items-center rounded-control bg-brand text-gold"><IconCoffee size={22} /></span>
            <span className="font-display text-xl font-bold text-brand">Bloom</span>
          </header>
          <div className="mx-auto max-w-7xl p-4 pb-28 md:p-8">
            <PedidosSinTomar oculto={pathname === "/dashboard/pedidos"} />
            <LowStockBanner />
            <motion.div key={pathname} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>
              {children}
            </motion.div>
          </div>
        </main>
        <MobileBottomNav onMoreClick={() => setSidebarOpen(true)} />
      </div>

      {comparisonPanel && (
        <SalesComparisonPanel comparisonType={comparisonPanel} onClose={() => setComparisonPanel(null)} />
      )}
    </div>
    </PedidosWebProvider>
  );
}
