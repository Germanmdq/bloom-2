"use client";

import { Button } from "@/components/base/buttons/button";
import { InputBase } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/native-select";
import { etiquetaPedido, mesaVisible, numeroPedido } from "@/lib/orders/etiqueta";
import { formatARS } from "@/lib/format";
import { useCallback, useEffect, useState, useMemo } from "react";
import { Order } from "@/lib/types";
import { IconLoader2, IconX, IconFilter, IconDownload, IconBike, IconBuildingStore, IconBuilding, IconToolsKitchen, IconAlertCircle, IconCircleCheck, IconRefresh, IconPrinter, IconFileInvoice } from "@tabler/icons-react";
import { getPaymentIcon, getPaymentLabel } from "@/lib/utils/payment";
import { motion, AnimatePresence } from "framer-motion";
import { CHANNEL_BADGE, CHANNEL_LABEL, CHANNEL_LEFT, getOrderChannel } from "@/lib/dashboard/order-channel";
import { ReceiptModal } from "@/components/pos/ReceiptModal";
import { createClient } from "@/lib/supabase/client";

type ViewMode = 'day' | 'week' | 'fortnight' | 'month';
/** Días que se piden según la vista: lo justo para mostrarla. */
const DIAS_VISTA: Record<ViewMode, number> = { day: 7, week: 28, fortnight: 45, month: 90 };

interface GroupedData {
    id: string;
    label: string;
    subLabel?: string;
    orders: Order[];
    total: number;
    count: number;
    date: Date;
}

function orderTypeLabel(order: any) {
    const t = order.delivery_type || order.order_type;
    if (t === "tribunales") return { label: "Tribunales", icon: <IconBuilding size={13} /> };
    if (t === "delivery")   return { label: "Delivery",   icon: <IconBike size={13} /> };
    // Los pedidos viejos dicen "retiro" aunque sean de mesa: primero se mira la mesa.
    const mesa = mesaVisible(order.table_id);
    if (mesa)               return { label: `Mesa ${mesa}`, icon: <IconToolsKitchen size={13} /> };
    if (order.origen === "web" || order.order_type === "TAKEAWAY") return { label: "Retiro", icon: <IconBuildingStore size={13} /> };
    return { label: "Mostrador", icon: <IconBuildingStore size={13} /> };
}

/** Cuenta corriente: pagado solo si lo cubren los abonos. El resto: solo si está cobrado. */
function isOrderPaid(o: any) {
    return o.es_cc ? o.estado_pago === 'pagado' : o.paid === true;
}

/** Ventas reales: sin abonos, comandas de mesa, cancelados ni pagos online sin terminar. */
function esVenta(o: any) {
    return !o.es_abono && !o.es_comanda && !['cancelado', 'pending_payment'].includes(o.status);
}

function faltaCobrar(o: any) {
    return o.es_cc && o.estado_pago ? Number(o.falta) || 0 : Number(o.total) || 0;
}

function isDeliveryOrder(o: Order & { delivery_type?: string | null }) {
    return String(o.delivery_type ?? "").toLowerCase() === "delivery";
}

export function OrderList() {
    const [orders, setOrders] = useState<Order[]>([]);
    const [fetchError, setFetchError] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [viewMode, setViewMode] = useState<ViewMode>('day');
    const [selectedGroup, setSelectedGroup] = useState<GroupedData | null>(null);
    const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
    const [unpaidOnly, setUnpaidOnly] = useState(false);
    const [togglingId, setTogglingId] = useState<string | null>(null);
    const [assigningDeliveryId, setAssigningDeliveryId] = useState<string | null>(null);

    // Reprint state
    const [reprintOrder, setReprintOrder] = useState<any | null>(null);
    const [reprintMode, setReprintMode] = useState<'ticket' | 'factura' | null>(null);
    const [isEmittingFactura, setIsEmittingFactura] = useState(false);
    const [reprintCaeData, setReprintCaeData] = useState<{ cae: string; expiration: string; voucherNumber: number } | null>(null);
    const [reprintFeedback, setReprintFeedback] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
    const supabase = createClient();

    // Advanced Filters
    const [searchTerm, setSearchTerm] = useState("");
    const [dateFilter, setDateFilter] = useState("");
    const [minAmount, setMinAmount] = useState("");
    const [maxAmount, setMaxAmount] = useState("");
    const [showFilters, setShowFilters] = useState(false);

    const [extra, setExtra] = useState(0);
    const dias = Math.min(365, DIAS_VISTA[viewMode] + extra);

    const fetchOrders = useCallback(async (opts?: { silent?: boolean }) => {
        const silent = opts?.silent === true;
        if (!silent) {
            setLoading(true);
            setFetchError(null);
        }
        try {
            const res = await fetch(`/api/orders/list?days=${dias}`, { credentials: "include" });
            const result = await res.json();
            if (!res.ok) {
                const msg =
                    typeof result.error === "string"
                        ? result.error
                        : res.status === 401
                          ? "Sesión inválida o no sos el admin del panel."
                          : `No se pudieron cargar los pedidos (${res.status}).`;
                setOrders([]);
                setFetchError(msg);
                console.error("[OrderList] /api/orders/list", res.status, result);
                return;
            }
            setOrders(Array.isArray(result.data) ? (result.data as Order[]).filter(esVenta) : []);
            setFetchError(null);
        } catch (e) {
            console.error(e);
            setOrders([]);
            setFetchError("Error de red al cargar pedidos.");
        } finally {
            if (!silent) setLoading(false);
        }
    }, [dias]);

    useEffect(() => {
        void fetchOrders();
        const interval = setInterval(() => document.visibilityState === "visible" && void fetchOrders({ silent: true }), 60000);
        return () => clearInterval(interval);
    }, [fetchOrders]);

    async function setOrderPaid(orderId: string, paid: boolean) {
        setTogglingId(orderId);
        try {
            const res = await fetch("/api/orders/paid", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ orderId, paid }),
            });
            if (!res.ok) {
                const j = await res.json().catch(() => ({}));
                console.error(j);
                return;
            }
            await fetchOrders();
        } finally {
            setTogglingId(null);
        }
    }

    function patchOrderDeliveryPerson(orderId: string, delivery_person_id: number | null) {
        setOrders((prev) =>
            prev.map((o) => (o.id === orderId ? { ...o, delivery_person_id } : o))
        );
        setSelectedOrder((prev) =>
            prev?.id === orderId ? { ...prev, delivery_person_id } : prev
        );
        setSelectedGroup((prev) =>
            prev
                ? {
                      ...prev,
                      orders: prev.orders.map((o) =>
                          o.id === orderId ? { ...o, delivery_person_id } : o
                      ),
                  }
                : null
        );
    }

    async function setDeliveryPerson(orderId: string, delivery_person_id: number | null) {
        setAssigningDeliveryId(orderId);
        try {
            const res = await fetch("/api/orders/delivery-person", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ orderId, delivery_person_id }),
            });
            if (!res.ok) {
                const j = await res.json().catch(() => ({}));
                console.error(j);
                return;
            }
            patchOrderDeliveryPerson(orderId, delivery_person_id);
            await fetchOrders();
        } finally {
            setAssigningDeliveryId(null);
        }
    }

    const unpaidSummary = useMemo(() => {
        const historyStart = new Date();
        historyStart.setDate(historyStart.getDate() - dias);
        
        const unpaid = orders.filter((o) => {
            const isUnpaid = !isOrderPaid(o as Order & { paid?: boolean });
            const isRecent = new Date(o.created_at) >= historyStart;
            return isUnpaid && isRecent;
        });
        
        const total = unpaid.reduce((s, o) => s + faltaCobrar(o), 0);
        return { count: unpaid.length, total };
    }, [orders, dias]);

    const visibleOrders = useMemo(() => {
        let items = unpaidOnly ? orders.filter((o) => !isOrderPaid(o as Order & { paid?: boolean })) : orders;

        if (searchTerm) {
            const low = searchTerm.toLowerCase();
            items = items.filter(o => 
                (o.customer_name?.toLowerCase().includes(low)) || 
                (o.table_id?.toString() === searchTerm)
            );
        }

        if (dateFilter) {
            // dateFilter is YYYY-MM-DD
            items = items.filter(o => o.created_at.startsWith(dateFilter));
        }

        if (minAmount) {
            items = items.filter(o => Number(o.total) >= Number(minAmount));
        }
        if (maxAmount) {
            items = items.filter(o => Number(o.total) <= Number(maxAmount));
        }

        return items;
    }, [orders, unpaidOnly, searchTerm, dateFilter, minAmount, maxAmount]);

    const exportToExcel = async () => {
        if (orders.length === 0) return;
        const rows: any[] = [];
        let grandTotal = 0;
        orders.forEach((order: any) => {
            const date = new Date(order.created_at);
            grandTotal += Number(order.total);
            const items = order.items || [];
            if (Array.isArray(items) && items.length > 0) {
                items.forEach((item: any) => {
                    rows.push({
                        "Fecha": date.toLocaleDateString("es-AR"),
                        "Hora": date.toLocaleTimeString("es-AR", { hour: '2-digit', minute: '2-digit' }),
                        "Cliente": etiquetaPedido(order),
                        "Tipo": orderTypeLabel(order).label,
                        "Método Pago": getPaymentLabel(order.payment_method),
                        "Producto": item.name,
                        "Cantidad": item.quantity || 1,
                        "Precio": item.price || 0,
                        "Subtotal": (item.price || 0) * (item.quantity || 1),
                    });
                });
            } else {
                rows.push({
                    "Fecha": date.toLocaleDateString("es-AR"),
                    "Hora": date.toLocaleTimeString("es-AR", { hour: '2-digit', minute: '2-digit' }),
                    "Cliente": etiquetaPedido(order),
                    "Tipo": orderTypeLabel(order).label,
                    "Método Pago": getPaymentLabel(order.payment_method),
                    "Producto": "Venta General", "Cantidad": 1,
                    "Precio": order.total, "Subtotal": order.total,
                });
            }
        });
        const XLSX = await import("xlsx");
        const wb = XLSX.utils.book_new();
        rows.push({}, { "Producto": "TOTAL", "Subtotal": grandTotal });
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "Pedidos");
        XLSX.writeFile(wb, `Bloom_${new Date().toLocaleDateString('es-AR').replace(/\//g, '-')}.xlsx`);
    };

    const groupedOrders = useMemo(() => {
        const groups: Record<string, GroupedData> = {};
        visibleOrders.forEach(order => {
            const date = new Date(order.created_at);
            const y = date.getFullYear();
            const m = date.getMonth();
            const d = date.getDate();
            const dayStr = String(d).padStart(2, '0');
            const monthStr = String(m + 1).padStart(2, '0');
            
            let key = "", label = "", subLabel = "";
            if (viewMode === 'day') {
                key = `${y}-${monthStr}-${dayStr}`;
                label = date.toLocaleDateString("es-AR", { weekday: 'long', day: 'numeric', month: 'long' });
                subLabel = `Día ${dayStr}/${monthStr}`;
            } else if (viewMode === 'week') {
                const first = new Date(y, 0, 1);
                const wn = Math.ceil(((date.getTime() - first.getTime()) / 86400000 + first.getDay() + 1) / 7);
                key = `${y}-W${wn}`; 
                label = `Semana ${wn}`; 
                subLabel = `Año ${y}`;
            } else if (viewMode === 'fortnight') {
                const fn = d <= 15 ? "1ra" : "2da";
                key = `${y}-${m}-${fn}`;
                label = `${fn} Quincena de ${date.toLocaleDateString("es-AR", { month: 'long' })}`;
                subLabel = `Año ${y}`;
            } else {
                key = `${y}-${m}`;
                label = date.toLocaleDateString("es-AR", { month: 'long' });
                subLabel = `Mensual ${y}`;
            }
            if (!groups[key]) groups[key] = { id: key, label, subLabel, orders: [], total: 0, count: 0, date };
            groups[key].orders.push(order);
            groups[key].total += Number(order.total);
            groups[key].count += 1;
        });
        return Object.values(groups).sort((a, b) => b.date.getTime() - a.date.getTime());
    }, [visibleOrders, viewMode]);

    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center py-40 gap-4">
                <IconLoader2 className="animate-spin text-accent-200" size={64} />
                <p className="text-text-secondary font-semibold text-xs">Cargando historial...</p>
            </div>
        );
    }

    if (fetchError) {
        return (
            <div className="rounded-2xl border-2 border-red-200 bg-red-50/90 p-6 space-y-3">
                <p className="font-semibold text-red-900">No se pudo cargar el historial</p>
                <p className="text-sm text-red-800 leading-relaxed">{fetchError}</p>
                <button
                    type="button"
                    onClick={() => void fetchOrders()}
                    className="rounded-xl bg-red-900 text-white px-4 py-2 text-sm font-semibold hover:bg-red-800"
                >
                    Reintentar
                </button>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Resumen impagos */}
            <div className={`rounded-2xl border-2 p-5 flex flex-wrap items-center justify-between gap-4 ${unpaidSummary.count > 0 ? "border-amber-400 bg-amber-50/90" : "border-border-table bg-background-primary-default"}`}>
                <div className="flex items-center gap-3">
                    <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${unpaidSummary.count > 0 ? "bg-amber-200 text-amber-900" : "bg-background-secondary-default text-text-secondary"}`}>
                        <IconAlertCircle size={24} />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                             <p className="text-xs font-semibold text-text-secondary">Cuentas por cobrar</p>
                             <span className="bg-amber-200 text-amber-900 text-xs font-semibold px-1.5 py-0.5 rounded ">Reciente</span>
                        </div>
                        <p className="text-xl font-semibold text-text-primary">
                             {unpaidSummary.count} pedido{unpaidSummary.count === 1 ? "" : "s"} sugerido{unpaidSummary.count === 1 ? "" : "s"}
                        </p>
                        <p className="text-sm font-semibold text-amber-800">
                            Pendientes (últimos {dias} días): <span className="text-lg">${Number(unpaidSummary.total || 0).toLocaleString("es-AR", { maximumFractionDigits: 0 })}</span>
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={() => setUnpaidOnly((v) => !v)}
                    className={`px-4 py-2.5 rounded-2xl text-sm font-semibold transition-all ${unpaidOnly ? "bg-accent-600 text-accent-200" : "bg-background-primary-default border border-border-table text-text-secondary hover:border-amber-300"}`}
                >
                    {unpaidOnly ? "Ver todos" : "Ver solo impagos"}
                </button>
            </div>

            {/* Leyenda de canales */}
            <div className="rounded-2xl border border-border-table bg-background-primary-default px-4 py-3 shadow-sm">
                <p className="mb-2 text-xs font-semibold text-text-secondary">Leyenda</p>
                <p className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-semibold text-text-primary leading-relaxed">
                    <span>🔴 Mesa</span>
                    <span>🟢 Delivery</span>
                    <span>🟡 Retiro en sucursal</span>
                </p>
            </div>

            {/* CONTROLS */}
            <div className="flex flex-wrap gap-3 items-center">
                <div className="bg-background-primary-default rounded-2xl p-1.5 shadow-sm border border-border-table flex gap-1 flex-wrap">
                    {(['day', 'week', 'fortnight', 'month'] as ViewMode[]).map(mode => (
                        <button key={mode} onClick={() => setViewMode(mode)}
                            className={`px-3 py-2 rounded-xl text-xs font-semibold transition-all ${viewMode === mode ? "bg-accent-100 text-text-primary shadow-sm" : "text-text-secondary hover:text-text-secondary"}`}
                        >
                            {mode === 'day' ? 'Día' : mode === 'week' ? 'Semana' : mode === 'fortnight' ? 'Quincena' : 'Mes'}
                        </button>
                    ))}
                </div>

                <button
                    type="button"
                    onClick={() => setShowFilters(!showFilters)}
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-2xl text-sm font-semibold shadow-sm transition-all active:scale-95 border ${showFilters ? "bg-accent-600 text-accent-200 border-accent-600" : "bg-background-primary-default border-border-table text-text-secondary hover:border-black/20"}`}
                >
                    <IconFilter size={16} /> {showFilters ? "Ocultar Filtros" : "Búsqueda Avanzada"}
                </button>

                <div className="ml-auto flex flex-wrap items-center gap-2">
                    <Button
                        type="button"
                        onClick={() => void fetchOrders({ silent: true })}
                        variant="secondary" size="large"
                    >
                        <IconRefresh size={16} /> Actualizar
                    </Button>
                    <button onClick={exportToExcel}
                        className="flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white px-4 py-2.5 rounded-2xl text-sm font-semibold shadow transition-all active:scale-95"
                    >
                        <IconDownload size={16} /> Excel
                    </button>
                </div>
            </div>

            {/* ADVANCED FILTERS PANEL */}
            <AnimatePresence>
                {showFilters && (
                    <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        className="overflow-hidden"
                    >
                        <div className="bg-background-primary-default rounded-2xl border border-border-table p-6 shadow-sm grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-text-secondary ml-1">Cliente / Mesa</label>
                                <InputBase
                                    type="text"
                                    placeholder="Nombre o Nº Mesa..."
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    size="large" fieldClassName="w-full"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-text-secondary ml-1">Fecha</label>
                                <InputBase
                                    type="date"
                                    value={dateFilter}
                                    onChange={(e) => setDateFilter(e.target.value)}
                                    size="large" fieldClassName="w-full"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-text-secondary ml-1">Monto Mínimo</label>
                                <InputBase
                                    type="number"
                                    placeholder="$ Min"
                                    value={minAmount}
                                    onChange={(e) => setMinAmount(e.target.value)}
                                    size="large" fieldClassName="w-full"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-text-secondary ml-1">Monto Máximo</label>
                                <InputBase
                                    type="number"
                                    placeholder="$ Max"
                                    value={maxAmount}
                                    onChange={(e) => setMaxAmount(e.target.value)}
                                    size="large" fieldClassName="w-full"
                                />
                            </div>
                            {(searchTerm || dateFilter || minAmount || maxAmount) && (
                                <div className="lg:col-span-4 flex justify-end">
                                    <button
                                        onClick={() => {
                                            setSearchTerm("");
                                            setDateFilter("");
                                            setMinAmount("");
                                            setMaxAmount("");
                                        }}
                                        className="text-xs font-semibold bg-red-50 text-red-600 px-3 py-1.5 rounded-lg hover:bg-red-100 transition-colors"
                                    >
                                        Limpiar Filtros
                                    </button>
                                </div>
                            )}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* GRID */}
            {groupedOrders.length === 0 ? (
                <div className="text-center py-20 opacity-50">
                    <IconFilter size={48} className="mx-auto mb-4" />
                    <p className="font-semibold">No hay órdenes para mostrar</p>
                </div>
            ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {groupedOrders.map((group, idx) => (
                        <motion.button key={group.id} layoutId={`card-${group.id}`}
                            onClick={() => setSelectedGroup(group)}
                            initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: idx * 0.04 }}
                            className="bg-background-primary-default rounded-2xl p-5 border border-border-table shadow-sm hover:shadow-lg hover:-translate-y-1 transition-all text-left"
                        >
                            <p className="text-xs font-semibold text-accent-200 mb-1.5 bg-accent-600 w-fit px-2 py-0.5 rounded-md">
                                {group.subLabel}
                            </p>
                            <h3 className="text-lg font-semibold text-text-primary capitalize leading-tight mb-4">{group.label}</h3>
                            <div className="space-y-1">
                                <div className="flex justify-between items-baseline">
                                    <span className="text-xs font-semibold text-text-secondary ">Ventas</span>
                                    <span className="text-2xl font-semibold text-text-primary">${Number(group.total || 0).toLocaleString('es-AR')}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-xs font-semibold text-text-secondary ">Órdenes</span>
                                    <span className="text-sm font-semibold text-text-secondary">{group.count}</span>
                                </div>
                            </div>
                        </motion.button>
                    ))}
                </div>
            )}

            {/* DETAIL MODAL — group */}
            <AnimatePresence>
                {selectedGroup && !selectedOrder && (
                    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center sm:p-6">
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => setSelectedGroup(null)}
                            className="absolute inset-0 bg-black/60 "
                        />
                        <motion.div layoutId={`card-${selectedGroup.id}`}
                            className="bg-background-primary-default w-full sm:max-w-2xl max-h-[92vh] sm:max-h-[88vh] rounded-t-2xl sm:rounded-2xl overflow-hidden shadow-dropdown relative flex flex-col"
                        >
                            {/* Header */}
                            <div className="bg-accent-100 px-5 py-5 sm:px-8 sm:py-7 flex justify-between items-start shrink-0">
                                <div>
                                    <p className="text-xs font-semibold text-black/50 mb-0.5">{selectedGroup.subLabel}</p>
                                    <h2 className="text-xl sm:text-3xl font-semibold text-text-primary capitalize leading-tight">{selectedGroup.label}</h2>
                                    <div className="flex items-center gap-3 mt-3">
                                        <div className="bg-accent-600 text-white px-3 py-1.5 rounded-xl">
                                            <p className="text-xs font-semibold opacity-60">Total</p>
                                            <p className="text-lg font-semibold">${Number(selectedGroup.total || 0).toLocaleString('es-AR')}</p>
                                        </div>
                                        <div className="bg-white/60 px-3 py-1.5 rounded-xl">
                                            <p className="text-xs font-semibold opacity-60">Órdenes</p>
                                            <p className="text-lg font-semibold">{selectedGroup.count}</p>
                                        </div>
                                    </div>
                                </div>
                                <button onClick={() => setSelectedGroup(null)}
                                    className="w-9 h-9 rounded-full bg-black/10 hover:bg-accent-600 hover:text-white transition-colors flex items-center justify-center shrink-0"
                                >
                                    <IconX size={18} />
                                </button>
                            </div>

                            {/* Lista de pedidos */}
                            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-2">
                                {selectedGroup.orders.map(order => {
                                    const o = order as Order & { paid?: boolean };
                                    const paid = isOrderPaid(o);
                                    const channel = getOrderChannel(o);
                                    const chLeft = CHANNEL_LEFT[channel];
                                    const chBadge = CHANNEL_BADGE[channel];
                                    const chShort = CHANNEL_LABEL[channel];
                                    const { label: typeLabel, icon: typeIcon } = orderTypeLabel(o);
                                    const time = new Date(o.created_at).toLocaleTimeString("es-AR", { hour: '2-digit', minute: '2-digit' });
                                    const frame = paid
                                        ? "border border-border-table bg-background-primary-default shadow-sm"
                                        : "border-2 border-red-500 bg-red-50 shadow-lg shadow-red-900/10";
                                    return (
                                        <div
                                            key={o.id}
                                            className={`rounded-2xl transition-all flex flex-col gap-2 p-2 ${frame} ${chLeft}`}
                                        >
                                            <button type="button" onClick={() => setSelectedOrder(o)}
                                                className="w-full hover:bg-background-primary-default rounded-2xl px-3 py-3 text-left flex items-center gap-3 transition-colors"
                                            >
                                                <span
                                                    className={`shrink-0 rounded-xl px-3 py-2 text-xs font-semibold shadow-sm ${chBadge}`}
                                                    title={chShort}
                                                >
                                                    {chShort}
                                                </span>
                                                <div className={`shrink-0 ${paid ? "text-text-secondary" : "text-red-500"}`}>{typeIcon}</div>
                                                <div className="flex-1 min-w-0">
                                                    <p className="text-xs font-semibold text-red-600 mb-0.5">
                                                        {numeroPedido(o as any) ? `Pedido ${numeroPedido(o as any)}` : "Pedido"}
                                                    </p>
                                                    <p className="font-semibold text-text-primary text-base truncate">
                                                        {etiquetaPedido(o as any)}
                                                    </p>
                                                    <p className="text-xs text-text-secondary flex items-center gap-1.5 mt-1 flex-wrap">
                                                        <span>{time}</span>
                                                        <span className="w-1 h-1 bg-gray-300 rounded-full" />
                                                        <span>{typeLabel}</span>
                                                        {o.customer_phone && (
                                                            <>
                                                                <span className="w-1 h-1 bg-gray-300 rounded-full" />
                                                                <span>{o.customer_phone}</span>
                                                            </>
                                                        )}
                                                        <span className={`ml-1 px-2.5 py-1 rounded-lg text-xs font-semibold ${paid ? "bg-emerald-100 text-emerald-800" : "bg-red-600 text-white shadow-sm shadow-red-600/20"}`}>
                                                            {paid ? "Pagado" : (o as any).estado_pago === "parcial" ? `Parcial: faltan ${formatARS((o as any).falta)}` : "Impago"}
                                                        </span>
                                                    </p>
                                                </div>
                                                <div className="text-right shrink-0">
                                                    <p className={`font-semibold text-lg ${paid ? "text-text-primary" : "text-red-700"}`}>${Number(o.total).toLocaleString('es-AR')}</p>
                                                    {!paid && <p className="text-xs font-semibold text-red-500">Sin cobrar</p>}
                                                </div>
                                            </button>
                                            <div className="flex flex-col items-stretch gap-2 px-2 pb-2 sm:flex-row sm:items-center sm:justify-end">
                                                {isDeliveryOrder(o) && (
                                                    <div className="flex items-center gap-2 sm:mr-auto">
                                                        <label className="text-xs font-semibold text-text-secondary shrink-0">
                                                            Repartidor
                                                        </label>
                                                        <NativeSelect
                                                            value={
                                                                o.delivery_person_id != null
                                                                    ? String(o.delivery_person_id)
                                                                    : ""
                                                            }
                                                            disabled={assigningDeliveryId === o.id}
                                                            onClick={(e) => e.stopPropagation()}
                                                            onChange={(e) => {
                                                                e.stopPropagation();
                                                                const v = e.target.value;
                                                                void setDeliveryPerson(
                                                                    o.id,
                                                                    v === "" ? null : Number(v)
                                                                );
                                                            }}
                                                            
                                                        >
                                                            <option value="">Sin asignar</option>
                                                            {[1, 2, 3, 4, 5].map((n) => (
                                                                <option key={n} value={n}>
                                                                    {n}
                                                                </option>
                                                            ))}
                                                        </NativeSelect>
                                                    </div>
                                                )}
                                                {!(o as any).es_cc && <button
                                                    type="button"
                                                    disabled={togglingId === o.id}
                                                    onClick={(e) => { e.stopPropagation(); void setOrderPaid(o.id, !paid); }}
                                                    className={`inline-flex items-center justify-center gap-1.5 text-xs font-semibold px-4 py-2 rounded-2xl transition-all ${paid ? "bg-background-primary-default border border-red-200 text-red-600 hover:bg-red-50" : "bg-emerald-600 text-white shadow-lg shadow-emerald-700/20 hover:bg-emerald-700"}`}
                                                >
                                                    {togglingId === o.id ? <IconLoader2 className="animate-spin" size={14} /> : paid ? <><IconAlertCircle size={14} /> Marcar impago</> : <><IconCircleCheck size={14} /> Marcar pagado</>}
                                                </button>}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* DETAIL MODAL — single order */}
            <AnimatePresence>
                {selectedOrder && (
                    <div className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center sm:p-6">
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => setSelectedOrder(null)}
                            className="absolute inset-0 bg-black/60 "
                        />
                        <motion.div initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 60, opacity: 0 }}
                            className={`bg-background-primary-default w-full sm:max-w-md max-h-[85vh] rounded-t-2xl sm:rounded-2xl overflow-hidden shadow-dropdown relative flex flex-col border-2 border-border-table ${CHANNEL_LEFT[getOrderChannel(selectedOrder)]}`}
                        >
                            <div className="px-5 pt-7 pb-4 border-b border-border-table flex items-start justify-between shrink-0">
                                <div>
                                    <span
                                        className={`inline-flex rounded-lg px-2.5 py-1 text-xs font-semibold mb-2 ${CHANNEL_BADGE[getOrderChannel(selectedOrder)]}`}
                                    >
                                        {CHANNEL_LABEL[getOrderChannel(selectedOrder)]}
                                    </span>
                                    <p className="font-semibold text-text-primary text-lg">{etiquetaPedido(selectedOrder as any)}</p>
                                    <p className="text-xs font-semibold text-red-600 mt-1">
                                        {numeroPedido(selectedOrder as any) ? `Pedido ${numeroPedido(selectedOrder as any)}` : "Pedido"}
                                    </p>
                                    {selectedOrder.customer_phone && (
                                        <a href={`tel:${selectedOrder.customer_phone}`} className="text-sm text-bloom-600 font-semibold">{selectedOrder.customer_phone}</a>
                                    )}
                                    <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                                        <span className="text-xs font-semibold text-text-secondary bg-background-secondary-default px-2 py-1 rounded-lg flex items-center gap-1">
                                            {orderTypeLabel(selectedOrder).icon} {orderTypeLabel(selectedOrder).label}
                                        </span>
                                        {selectedOrder.delivery_info && (
                                            <span className="text-xs text-text-secondary bg-background-secondary-default px-2 py-1 rounded-lg max-w-xs truncate">{selectedOrder.delivery_info}</span>
                                        )}
                                    </div>
                                </div>
                                <button onClick={() => setSelectedOrder(null)}
                                    className="w-9 h-9 rounded-full bg-background-secondary-default hover:bg-background-tertiary-default flex items-center justify-center shrink-0"
                                >
                                    <IconX size={18} />
                                </button>
                            </div>

                            <div className="flex-1 overflow-y-auto p-5 space-y-2">
                                {(selectedOrder.items || []).length === 0 ? (
                                    <p className="text-text-secondary text-sm">Sin detalle de items</p>
                                ) : (
                                    (selectedOrder.items as any[]).map((item: any, i: number) => (
                                        <div key={i} className="flex items-start justify-between gap-3 py-2 border-b border-border-table last:border-0">
                                            <div className="flex-1">
                                                <p className="font-semibold text-text-primary text-sm">{item.quantity > 1 && <span className="text-bloom-600 font-semibold">{item.quantity}x </span>}{item.name}</p>
                                                {item.variants?.length > 0 && (
                                                    <p className="text-xs text-text-secondary mt-0.5">{item.variants.join(", ")}</p>
                                                )}
                                                {item.observations && (
                                                    <p className="text-xs text-text-secondary italic">
                                                        {`\u201C${item.observations}\u201D`}
                                                    </p>
                                                )}
                                            </div>
                                            <p className="text-sm font-semibold text-text-secondary shrink-0">${((item.price || 0) * (item.quantity || 1)).toLocaleString('es-AR')}</p>
                                        </div>
                                    ))
                                )}
                            </div>

                            <div className="shrink-0 px-5 py-4 border-t border-border-table flex flex-col gap-3 bg-background-secondary-default">
                                <div className="flex justify-between items-center">
                                    <div>
                                        <p className="text-xs text-text-secondary">{new Date(selectedOrder.created_at).toLocaleString("es-AR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>
                                        {selectedOrder.payment_method && (
                                            <div className="flex items-center gap-1 mt-0.5">
                                                {getPaymentIcon(selectedOrder.payment_method)}
                                                <span className="text-xs font-semibold text-text-secondary">{getPaymentLabel(selectedOrder.payment_method)}</span>
                                            </div>
                                        )}
                                    </div>
                                    <p className="text-2xl font-semibold text-text-primary">${Number(selectedOrder.total).toLocaleString('es-AR')}</p>
                                </div>
                                <div className="flex flex-col gap-3">
                                    {isDeliveryOrder(selectedOrder as Order) && (
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-xs font-semibold text-text-secondary">
                                                Repartidor
                                            </span>
                                            <NativeSelect
                                                value={
                                                    selectedOrder.delivery_person_id != null
                                                        ? String(selectedOrder.delivery_person_id)
                                                        : ""
                                                }
                                                disabled={assigningDeliveryId === selectedOrder.id}
                                                onChange={(e) => {
                                                    const v = e.target.value;
                                                    void setDeliveryPerson(
                                                        selectedOrder.id,
                                                        v === "" ? null : Number(v)
                                                    );
                                                }}
                                                
                                            >
                                                <option value="">Sin asignar</option>
                                                {[1, 2, 3, 4, 5].map((n) => (
                                                    <option key={n} value={n}>
                                                        {n}
                                                    </option>
                                                ))}
                                            </NativeSelect>
                                        </div>
                                    )}
                                    <div className="flex items-center justify-between gap-2">
                                    <span className={`text-xs font-semibold px-3 py-2 rounded-xl ${isOrderPaid(selectedOrder) ? "bg-emerald-100 text-emerald-800" : "bg-red-600 text-white shadow-sm shadow-red-600/20"}`}>
                                        {isOrderPaid(selectedOrder) ? "Pagado" : "Impago"}
                                    </span>
                                    <button
                                        type="button"
                                        disabled={togglingId === selectedOrder.id}
                                        onClick={() => void setOrderPaid(selectedOrder.id, !isOrderPaid(selectedOrder))}
                                        className={`text-xs font-semibold px-4 py-2 rounded-xl ${isOrderPaid(selectedOrder) ? "bg-background-primary-default border border-red-200 text-red-600 hover:bg-red-50" : "bg-emerald-600 text-white hover:bg-emerald-700"}`}
                                    >
                                        {togglingId === selectedOrder.id ? "…" : isOrderPaid(selectedOrder) ? "Marcar impago" : "Marcar pagado"}
                                    </button>
                                    </div>

                                    {/* ── REIMPRIMIR TICKET / FACTURA ── */}
                                    <div className="flex items-center gap-2 pt-1 border-t border-border-table">
                                        <Button
                                            type="button"
                                            onClick={() => {
                                                setReprintOrder(selectedOrder);
                                                setReprintCaeData(null);
                                                setReprintMode('ticket');
                                            }}
                                            variant="secondary" size="large" className="flex-1"
                                        >
                                            <IconPrinter size={16} /> Ticket
                                        </Button>
                                        <button
                                            type="button"
                                            disabled={isEmittingFactura}
                                            onClick={async () => {
                                                const order = selectedOrder as any;
                                                // If already has CAE, just reprint
                                                if (order.cae && order.voucher_number) {
                                                    setReprintOrder(order);
                                                    setReprintCaeData({
                                                        cae: String(order.cae),
                                                        expiration: String(order.cae_expiration ?? ''),
                                                        voucherNumber: Number(order.voucher_number),
                                                    });
                                                    setReprintMode('factura');
                                                    return;
                                                }
                                                // Emit new factura
                                                setIsEmittingFactura(true);
                                                try {
                                                    const res = await fetch('/api/facturar', {
                                                        method: 'POST',
                                                        headers: { 'Content-Type': 'application/json' },
                                                        body: JSON.stringify({ amount: Number(order.total) }),
                                                    });
                                                    const data = await res.json();
                                                    if (!res.ok) throw new Error(data.details || data.error || 'Error al facturar');
                                                    const caeInfo = {
                                                        cae: String(data.cae),
                                                        expiration: String(data.expiration),
                                                        voucherNumber: Number(data.voucher_number),
                                                    };
                                                    await supabase.from('orders').update({
                                                        cae: caeInfo.cae,
                                                        cae_expiration: caeInfo.expiration,
                                                        voucher_number: caeInfo.voucherNumber,
                                                    }).eq('id', order.id);
                                                    setReprintOrder(order);
                                                    setReprintCaeData(caeInfo);
                                                    setReprintMode('factura');
                                                    setReprintFeedback({ message: 'Factura emitida ✅', type: 'success' });
                                                } catch (err: any) {
                                                    setReprintFeedback({ message: `ARCA: ${err.message}`, type: 'error' });
                                                } finally {
                                                    setIsEmittingFactura(false);
                                                }
                                            }}
                                            className={`flex-1 flex items-center justify-center gap-2 h-11 rounded-xl font-semibold text-xs transition-all active:scale-95 disabled:opacity-40 ${
                                                (selectedOrder as any).cae
                                                    ? 'bg-green-50 text-green-700 hover:bg-green-100'
                                                    : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                                            }`}
                                        >
                                            {isEmittingFactura
                                                ? <><IconLoader2 size={16} className="animate-spin" /> Emitiendo...</>
                                                : <><IconFileInvoice size={16} /> {(selectedOrder as any).cae ? 'Reimprimir Factura' : 'Emitir Factura C'}</>
                                            }
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* ── REPRINT RECEIPT MODAL ── */}
            {reprintMode && reprintOrder && (
                <ReceiptModal
                    tableId={reprintOrder.table_id || 0}
                    invoiceType={reprintMode === 'factura' ? 'Factura C' : 'Sin Validez'}
                    extraTotal={0}
                    cart={(Array.isArray(reprintOrder.items) ? reprintOrder.items : []).filter((i: any) => i.id !== 'meta-customer').map((i: any) => ({
                        id: i.id || i.product_id || 'r-' + Math.random(),
                        name: i.name || 'Ítem',
                        price: Number(i.price || 0),
                        quantity: Number(i.quantity || 1),
                    }))}
                    total={Number(reprintOrder.total)}
                    customerName={reprintOrder.customer_name || ''}
                    customerId={reprintOrder.customer_id}
                    isKitchen={false}
                    isPreview={false}
                    cae={reprintCaeData?.cae}
                    voucherNumber={reprintCaeData?.voucherNumber}
                    caeExpiration={reprintCaeData?.expiration}
                    onClose={() => {
                        setReprintMode(null);
                        setReprintOrder(null);
                        setReprintCaeData(null);
                        void fetchOrders({ silent: true });
                    }}
                />
            )}

            {/* ── REPRINT FEEDBACK ── */}
            <AnimatePresence>
                {reprintFeedback && (
                    <div className="fixed inset-0 z-[300] flex items-center justify-center pointer-events-none">
                        <motion.div
                            initial={{ opacity: 0, scale: 0.9 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.9 }}
                            className={`pointer-events-auto px-8 py-5 rounded-2xl shadow-dropdown font-semibold text-sm ${
                                reprintFeedback.type === 'success' ? 'bg-accent-700 text-white' : 'bg-background-primary-default text-red-500 border border-red-100'
                            }`}
                        >
                            {reprintFeedback.message}
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
            {dias < 365 && (
                <Button type="button" onClick={() => setExtra((n) => n + 30)} variant="secondary" size="large" className="w-full">
                    Ver 30 días más
                </Button>
            )}
        </div>
    );
}
