"use client";

import { useState } from "react";
import { useStockBajo } from "@/lib/hooks/useStockBajo";
import Link from "next/link";
import { IconAlertTriangle, IconChevronRight, IconX } from "@tabler/icons-react";

/** Solo en las pantallas de stock. En el resto del panel queda el número en el menú. */
export function LowStockBanner() {
    const { data: lowStockItems = [] } = useStockBajo();
    const [dismissed, setDismissed] = useState(false);

    if (dismissed || lowStockItems.length === 0) return null;

    const previewNames = lowStockItems.slice(0, 3).join(", ");
    const remainingCount = lowStockItems.length - 3;

    return (
        <div className="mb-6 bg-gradient-to-r from-amber-500/10 via-amber-500/15 to-orange-500/10 border border-amber-500/30 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm backdrop-blur-md">
            <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-md shadow-amber-500/20">
                    <IconAlertTriangle size={20} />
                </div>
                <div>
                    <div className="flex items-center gap-2">
                        <span className="font-black text-amber-900 text-sm uppercase tracking-wide">
                            Atención: {lowStockItems.length} {lowStockItems.length === 1 ? 'ítem en stock crítico' : 'ítems en stock crítico'}
                        </span>
                    </div>
                    <p className="text-xs text-amber-800 font-medium mt-0.5">
                        {previewNames} {remainingCount > 0 && `(+${remainingCount} más)`}
                    </p>
                </div>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-center">
                <Link
                    href="/dashboard/compras-y-stock"
                    className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black text-xs uppercase tracking-wider flex items-center gap-1 shadow-sm transition-all"
                >
                    Reponer <IconChevronRight size={14} />
                </Link>
                <button
                    onClick={() => setDismissed(true)}
                    className="p-1.5 text-amber-700 hover:text-amber-900 rounded-lg hover:bg-amber-200/50 transition-colors"
                    title="Cerrar aviso"
                >
                    <IconX size={16} />
                </button>
            </div>
        </div>
    );
}
