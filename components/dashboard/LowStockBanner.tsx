"use client";

import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { IconAlertTriangle, IconChevronRight, IconX } from "@tabler/icons-react";

interface LowStockItem {
    id: string;
    name: string;
    stock: number;
    min_stock: number;
    type: "product" | "insumo";
}

export function LowStockBanner() {
    const [lowStockItems, setLowStockItems] = useState<LowStockItem[]>([]);
    const [dismissed, setDismissed] = useState(false);
    const supabase = createClient();

    const fetchLowStock = async () => {
        try {
            // 1. Productos con track_stock
            const [{ data: prods }, { data: insumos }] = await Promise.all([
                supabase.from("products").select("id, name, stock, min_stock, track_stock").eq("track_stock", true),
                supabase.from("insumos").select("id, nombre, stock_actual, stock_minimo, activo").eq("activo", true),
            ]);

            const lowProds: LowStockItem[] = (prods || [])
                .filter((p: any) => Number(p.stock) <= Number(p.min_stock || 0))
                .map((p: any) => ({
                    id: p.id,
                    name: p.name,
                    stock: Number(p.stock) || 0,
                    min_stock: Number(p.min_stock) || 0,
                    type: "product" as const,
                }));

            const lowInsumos: LowStockItem[] = (insumos || [])
                .filter((i: any) => Number(i.stock_actual) <= Number(i.stock_minimo || 0))
                .map((i: any) => ({
                    id: i.id,
                    name: i.nombre,
                    stock: Number(i.stock_actual) || 0,
                    min_stock: Number(i.stock_minimo) || 0,
                    type: "insumo" as const,
                }));

            setLowStockItems([...lowProds, ...lowInsumos]);
        } catch (err) {
            console.warn("Error fetching low stock:", err);
        }
    };

    useEffect(() => {
        fetchLowStock();

        // Realtime subscription for product stock changes
        const channel = supabase
            .channel("low_stock_watch")
            .on("postgres_changes", { event: "*", schema: "public", table: "products" }, () => {
                fetchLowStock();
            })
            .on("postgres_changes", { event: "*", schema: "public", table: "insumos" }, () => {
                fetchLowStock();
            })
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, []);

    if (dismissed || lowStockItems.length === 0) return null;

    const previewNames = lowStockItems.slice(0, 3).map(i => i.name).join(", ");
    const remainingCount = lowStockItems.length - 3;

    return (
        <Alert
            tone="warn"
            className="mb-4"
            action={
                <span className="flex gap-2">
                    <Button asChild size="sm" variant="outline"><Link href="/dashboard/compras-y-stock">Reponer</Link></Button>
                    <Button size="sm" variant="ghost" onClick={() => setDismissed(true)}>Ocultar</Button>
                </span>
            }
        >
            <span className="block font-bold">Poco stock: {lowStockItems.length} {lowStockItems.length === 1 ? "producto" : "productos"}</span>
            <span className="block font-medium">{previewNames}{remainingCount > 0 && ` y ${remainingCount} más`}</span>
        </Alert>
    );
}
