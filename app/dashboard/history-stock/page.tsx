"use client";

import { InputBase } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/native-select";
import { useState, useMemo } from "react";
import { 
    useInventoryMovements, 
    useSuppliers,
    useProducts
} from "@/lib/hooks/use-pos-data";
import { 
    IconLoader2, IconSearch, IconCalendar, IconUsers, IconPackage, IconHistory, IconFilter, IconArrowUpRight, IconArrowDownLeft, IconRefresh
} from "@tabler/icons-react";
import { motion } from "framer-motion";

type Timeframe = 'ALL' | 'TODAY' | 'WEEK' | 'MONTH';

export default function HistoryStockPage() {
    const { data: movements = [], isLoading: movementsLoading, refetch } = useInventoryMovements();
    const { data: suppliers = [] } = useSuppliers();
    const { data: products = [] } = useProducts();

    // Filters
    const [searchTerm, setSearchTerm] = useState("");
    const [supplierFilter, setSupplierFilter] = useState("");
    const [timeframe, setTimeframe] = useState<Timeframe>('ALL');

    const filteredMovements = useMemo(() => {
        return movements.filter((mov: any) => {
            // Product IconSearch
            const productName = mov.products?.name?.toLowerCase() || "";
            const matchesProduct = productName.includes(searchTerm.toLowerCase());
            
            // Supplier IconFilter
            const matchesSupplier = !supplierFilter || mov.supplier_id === supplierFilter;
            
            // Timeframe IconFilter
            if (!matchesProduct || !matchesSupplier) return false;
            if (timeframe === 'ALL') return true;
            
            const movDate = new Date(mov.created_at);
            const now = new Date();
            
            if (timeframe === 'TODAY') {
                return movDate.toDateString() === now.toDateString();
            }
            if (timeframe === 'WEEK') {
                const oneWeekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
                return movDate >= oneWeekAgo;
            }
            if (timeframe === 'MONTH') {
                const oneMonthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
                return movDate >= oneMonthAgo;
            }
            return true;
        });
    }, [movements, searchTerm, supplierFilter, timeframe]);

    if (movementsLoading) {
        return (
            <div className="h-full flex flex-col items-center justify-center py-40 gap-4">
                <IconLoader2 className="animate-spin text-text-tertiary" size={64} />
                <p className="text-text-secondary font-semibold text-xs">Cargando Historial...</p>
            </div>
        );
    }

    return (
        <div className="p-4 md:p-8 max-w-7xl mx-auto pb-40">
            <header className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-12">
                <div>
                    <h1 className="text-4xl font-semibold text-text-primary tracking-tight mb-1 ">Historial de Stock</h1>
                    <p className="text-text-secondary font-semibold text-xs ">Auditoría de Insumos y Movimientos</p>
                </div>
                <button 
                    onClick={() => refetch()}
                    className="w-12 h-12 rounded-2xl bg-background-primary-default border border-border-table shadow-sm flex items-center justify-center text-text-secondary hover:text-text-primary hover:rotate-180 transition-all duration-500"
                >
                    <IconRefresh size={20} />
                </button>
            </header>

            {/* FILTERS BAR */}
            <div className="bg-background-primary-default p-8 rounded-2xl shadow-sm border border-border-table mb-10 space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {/* IconSearch by Product */}
                    <div className="relative">
                        <label className="block text-xs font-semibold text-text-secondary mb-2 ml-1">Buscar Producto</label>
                        <div className="relative">
                            <IconSearch className="pointer-events-none absolute z-10 left-4 top-1/2 -translate-y-1/2 text-text-tertiary" size={18} />
                            <InputBase
                                type="text"
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                placeholder="Nombre del insumo..."
                                size="large" fieldClassName="w-full pl-12"
                            />
                        </div>
                    </div>

                    {/* IconFilter by Supplier */}
                    <div>
                        <label className="block text-xs font-semibold text-text-secondary mb-2 ml-1">Filtrar Proveedor</label>
                        <div className="relative">
                            <IconUsers className="pointer-events-none absolute z-10 left-4 top-1/2 -translate-y-1/2 text-text-tertiary" size={18} />
                            <NativeSelect 
                                value={supplierFilter}
                                onChange={(e) => setSupplierFilter(e.target.value)}
                                className="w-full" selectClassName="ps-12"
                            >
                                <option value="">Todos los Proveedores</option>
                                {suppliers.map((s: any) => (
                                    <option key={s.id} value={s.id}>{s.name}</option>
                                ))}
                            </NativeSelect>
                        </div>
                    </div>

                    {/* Timeframe */}
                    <div>
                        <label className="block text-xs font-semibold text-text-secondary mb-2 ml-1">Rango Temporal</label>
                        <div className="flex bg-background-secondary-default p-1 rounded-xl h-12">
                            {(['ALL', 'TODAY', 'WEEK', 'MONTH'] as Timeframe[]).map((tf) => (
                                <button
                                    key={tf}
                                    onClick={() => setTimeframe(tf)}
                                    className={`flex-1 rounded-lg font-semibold text-xs transition-all ${
                                        timeframe === tf 
                                        ? 'bg-background-primary-default text-text-primary shadow-sm' 
                                        : 'text-text-secondary hover:text-text-secondary'
                                    }`}
                                >
                                    {tf === 'ALL' ? 'Todo' : tf === 'TODAY' ? 'Hoy' : tf === 'WEEK' ? 'Semana' : 'Mes'}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            </div>

            {/* TABLE */}
            <div className="bg-background-primary-default rounded-2xl shadow-sm overflow-hidden border border-border-table">
                <table className="w-full text-left border-collapse">
                    <thead className="bg-background-secondary-default/50 border-b border-border-table">
                        <tr>
                            <th className="p-8 text-xs font-semibold text-text-secondary ">Fecha / Hora</th>
                            <th className="p-8 text-xs font-semibold text-text-secondary ">Insumo</th>
                            <th className="p-8 text-xs font-semibold text-text-secondary text-right">Cantidad</th>
                            <th className="p-8 text-xs font-semibold text-text-secondary ">Motivo</th>
                            <th className="p-8 text-xs font-semibold text-text-secondary ">Proveedor</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-border-table font-semibold">
                        {filteredMovements.map((mov: any) => (
                            <tr key={mov.id} className="hover:bg-background-secondary-default/50 transition-colors group">
                                <td className="p-8 text-sm text-text-secondary">
                                    {new Date(mov.created_at).toLocaleString('es-AR', {
                                        day: '2-digit',
                                        month: '2-digit',
                                        year: '2-digit',
                                        hour: '2-digit',
                                        minute: '2-digit'
                                    })}
                                </td>
                                <td className="p-8">
                                    <div className="flex items-center gap-3">
                                        <div className="w-8 h-8 rounded-lg bg-background-secondary-default flex items-center justify-center text-text-secondary">
                                            <IconPackage size={14} />
                                        </div>
                                        <span className="text-text-primary">{mov.products?.name}</span>
                                    </div>
                                </td>
                                <td className={`p-8 text-right`}>
                                    <div className={`inline-flex items-center gap-2 px-4 py-2 rounded-2xl font-semibold ${mov.qty > 0 ? 'bg-green-50 text-green-600' : 'bg-red-50 text-red-600'}`}>
                                        {mov.qty > 0 ? <IconArrowUpRight size={14} /> : <IconArrowDownLeft size={14} />}
                                        {mov.qty > 0 ? '+' : ''}{mov.qty} <span className="text-xs ">{mov.products?.unit}</span>
                                    </div>
                                </td>
                                <td className="p-8">
                                    <span className={`px-3 py-1 rounded-full text-xs font-semibold 
 ${mov.reason === 'sale' ? 'bg-blue-50 text-blue-600' :
                                            mov.reason === 'purchase' ? 'bg-green-50 text-green-600' :
                                                mov.reason === 'waste' ? 'bg-red-50 text-red-600' : 'bg-background-secondary-default text-text-secondary'}`}>
                                        {mov.reason === 'sale' ? 'Venta' : mov.reason === 'purchase' ? 'Compra' : mov.reason === 'waste' ? 'Merma' : mov.reason}
                                    </span>
                                </td>
                                <td className="p-8">
                                    {mov.suppliers ? (
                                        <div className="flex items-center gap-2 text-emerald-600">
                                            <IconUsers size={14} className="opacity-50" />
                                            <span className="text-xs tracking-tight font-semibold">{mov.suppliers.name}</span>
                                        </div>
                                    ) : (
                                        <span className="text-xs text-text-secondary font-semibold italic">{mov.reason === 'sale' ? 'Sistema' : 'Manual'}</span>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                {filteredMovements.length === 0 && (
                    <div className="p-32 text-center">
                        <div className="w-20 h-20 bg-background-secondary-default rounded-full flex items-center justify-center mx-auto mb-6">
                            <IconHistory size={40} className="text-text-tertiary" />
                        </div>
                        <p className="text-text-secondary font-semibold text-xs">No se encontraron movimientos con estos filtros</p>
                        <button onClick={() => {setSearchTerm(""); setSupplierFilter(""); setTimeframe('ALL');}} className="mt-4 text-emerald-600 text-xs font-semibold hover:underline">Limpiar filtros</button>
                    </div>
                )}
            </div>
        </div>
    );
}
