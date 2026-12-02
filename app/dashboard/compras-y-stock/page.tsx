"use client";

import { Button } from "@/components/base/buttons/button";
import { LowStockBanner } from "@/components/dashboard/LowStockBanner";
import { useState, useMemo } from "react";
import {
    useProveedores, useInsumos, useInsumosByProveedor,
    useRegistrarCompra, useGastosFijos,
    useMarcarGastoPagado, useCreateProveedor, useCreateInsumo,
    usePagarSaldoProveedor, useUpdateGastoFijo, useCreateGastoFijo
} from "@/lib/hooks/use-compras-stock";
import {
    IconLoader2, IconAlertTriangle, IconCalendarDue, IconCash,
    IconCreditCard, IconPackage, IconShoppingCart, IconUsers,
    IconPlus, IconCheck, IconX, IconSearch, IconReceipt,
    IconBuildingStore, IconChevronDown, IconCoin, IconFileInvoice
} from "@tabler/icons-react";
import { motion, AnimatePresence } from "framer-motion";
import { AlertasVencimientos } from "./AlertasVencimientos";
import { FormularioCompra } from "./FormularioCompra";
import { GestionPanel } from "./GestionPanel";


interface Proveedor { id: string; nombre: string; cuit: string | null; saldo_cc: number; telefono: string | null; }
interface Gasto { id: string; nombre: string; monto: number; fecha_vencimiento: string; estado: string; categoria: string; }

export default function ComprasYStockPage() {
    const { data: proveedores = [], isLoading: loadProv } = useProveedores();
    const { data: insumos = [], isLoading: loadIns } = useInsumos();
    const { data: gastosFijosTodos = [], isLoading: loadGastosTodos } = useGastosFijos();

    if (loadProv || loadIns || loadGastosTodos) {
        return (
            <div className="h-full flex items-center justify-center">
                <IconLoader2 className="animate-spin text-text-tertiary" size={64} />
            </div>
        );
    }

    return (
        <div className="pb-40">
            {/* HEADER */}
            <LowStockBanner />
            <header className="mb-10 flex flex-col md:flex-row md:items-end justify-between gap-6">
                <div>
                    <h1 className="text-4xl font-semibold text-text-primary tracking-tight mb-1 ">
                        Compras & Stock
                    </h1>
                    <p className="text-text-secondary font-semibold text-xs ">
                        Proveedores · Insumos · Gastos Fijos
                    </p>
                </div>

                <div className="flex gap-3">
                    <Button 
                        onClick={() => {
                            // Find the GestionPanel and trigger provider modal
                            window.dispatchEvent(new CustomEvent('open-provider-modal'));
                        }}
                        variant="secondary" size="large" type="submit"
                    >
                        <IconUsers size={16} /> + Proveedor
                    </Button>
                    <Button 
                        onClick={() => {
                            window.dispatchEvent(new CustomEvent('open-gasto-modal'));
                        }}
                        variant="primary" size="large" type="submit"
                    >
                        <IconReceipt size={16} /> + Gasto
                    </Button>
                </div>
            </header>

            {/* BLOQUE A: Gastos Fijos — siempre visibles */}
            <AlertasVencimientos gastos={gastosFijosTodos} />

            {/* BLOQUE B: Formulario de Compra */}
            <FormularioCompra proveedores={proveedores} />

            {/* BLOQUE C: Gestión Insumos, Proveedores & Compras */}
            <GestionPanel proveedores={proveedores} insumos={insumos} gastos={gastosFijosTodos} />
        </div>
    );
}
