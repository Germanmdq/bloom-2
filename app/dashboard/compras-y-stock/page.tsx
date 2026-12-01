"use client";

import { Loading } from "@/components/ui/feedback";
import { buttonVariants } from "@/components/ui/button";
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
            <Loading />
        );
    }

    return (
        <div className="pb-6">
            {/* HEADER */}
            <header className="mb-5 flex flex-col md:flex-row md:items-end justify-between gap-6">
                <div>
                    <h1 className="text-2xl font-bold md:text-3xl">
                        Compras & Stock
                    </h1>
                    <p className="text-gray-400 font-bold text-xs">
                        Proveedores · Insumos · Gastos Fijos
                    </p>
                </div>

                <div className="flex gap-3">
                    <button 
                        onClick={() => {
                            // Find the GestionPanel and trigger provider modal
                            window.dispatchEvent(new CustomEvent('open-provider-modal'));
                        }}
                        className={buttonVariants({ variant: "soft", size: "sm" })}
                    >
                        <IconUsers size={16} /> + Proveedor
                    </button>
                    <button 
                        onClick={() => {
                            window.dispatchEvent(new CustomEvent('open-gasto-modal'));
                        }}
                        className={buttonVariants({ size: "sm" })}
                    >
                        <IconReceipt size={16} /> + Gasto
                    </button>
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
