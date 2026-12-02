"use client";

import { InputBase } from "@/components/base/input/input";
import { Button } from "@/components/base/buttons/button";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { IconLoader2 } from "@tabler/icons-react";
import { CartItem } from "@/lib/store/order-store";
import { PaymentMethod } from "@/lib/types";
import { IconSearch, IconX, IconUser } from "@tabler/icons-react";
import { createClient } from "@/lib/supabase/client";

interface PaymentModalProps {
    tableId: number;
    total: number;
    finalTotal: number;
    discount: number;
    setDiscount: (v: number) => void;
    paymentMethod: PaymentMethod;
    setPaymentMethod: (m: PaymentMethod) => void;
    cart: CartItem[];
    isFinishing: boolean;
    onClose: () => void;
    onConfirm: (ctx?: { mpOrderId?: string | null; customerId?: string | null; printFactura?: boolean }) => void;
    onMpOrderReady?: (orderId: string | null) => void;
    waiterId?: string | null;
    selectedCustomerId?: string | null;
    setSelectedCustomerId?: (id: string | null) => void;
    customerName?: string;
    setCustomerName?: (name: string) => void;
    /** Descuento en pesos (se muestra solo en pantallas angostas, donde el modal es la única pantalla de cobro). */
    discountPesos?: number;
    onDiscountPesos?: (pesos: number) => void;
}

export function PaymentModal({
    tableId,
    total,
    finalTotal,
    discount,
    setDiscount,
    paymentMethod,
    setPaymentMethod,
    cart,
    isFinishing,
    onClose,
    onConfirm,
    waiterId = null,
    selectedCustomerId,
    setSelectedCustomerId,
    customerName,
    setCustomerName,
    discountPesos = 0,
    onDiscountPesos,
}: PaymentModalProps) {
    const supabase = createClient();
    const [willPrintFactura, setWillPrintFactura] = useState(false);

    const [q, setQ] = useState("");
    const [results, setResults] = useState<any[]>([]);
    const [isSearching, setIsSearching] = useState(false);
    const [clienteStamps, setClienteStamps] = useState<number | null>(null);
    const [linkedName, setLinkedName] = useState<string | null>(null);
    const needsCustomer = paymentMethod === "CUENTA_CORRIENTE" && !selectedCustomerId;

    const handleSearch = async (val: string) => {
        setQ(val);
        if (val.length < 2) { setResults([]); return; }
        setIsSearching(true);
        const isPhone = /^\d+$/.test(val.replace(/\s/g, ''));
        const { data } = await supabase
            .from('profiles')
            .select('id, full_name, balance, coffee_stamps, phone')
            .or(isPhone
                ? `phone.ilike.%${val.replace(/\s/g, '')}%`
                : `full_name.ilike.%${val}%,phone.ilike.%${val}%`)
            .limit(4);
        setResults(data || []);
        setIsSearching(false);
    };

    useEffect(() => {
        if (!selectedCustomerId) { setClienteStamps(null); setLinkedName(null); return; }
        supabase.from('profiles').select('full_name, coffee_stamps').eq('id', selectedCustomerId).maybeSingle()
            .then(({ data }) => {
                setClienteStamps(data?.coffee_stamps ?? null);
                setLinkedName(data?.full_name ?? null);
            });
    }, [selectedCustomerId]);

    const coffeeCountInCart = cart.reduce((acc, item) => {
        const n = item.name.toLowerCase();
        const esCafe = n.includes('café') || n.includes('cafe') ||
            n.includes('capuccino') || n.includes('submarino') ||
            n.includes('chocolatada') || n.includes('lágrima') || n.includes('lagrima');
        return esCafe ? acc + item.quantity : acc;
    }, 0);

    const stampsConCarrito = (clienteStamps ?? 0) + coffeeCountInCart;
    const cafeGratisDisponible = clienteStamps !== null && stampsConCarrito >= 10;

    return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 md:p-12">
            <div className="absolute inset-0 bg-black/60 " onClick={onClose} />
            <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                className="relative bg-background-primary-default w-full max-w-5xl max-h-[96dvh] rounded-2xl overflow-hidden shadow-dropdown flex flex-col md:flex-row"
            >
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (!isFinishing && !needsCustomer) {
                            onConfirm({ customerId: selectedCustomerId, printFactura: willPrintFactura });
                        }
                    }}
                    className="flex flex-col md:flex-row w-full h-full"
                >
                <div className="md:w-1/3 bg-accent-100 p-4 md:p-7 flex flex-col justify-between relative overflow-hidden shrink-0">
                    <div>
                        <h3 className="text-xs md:text-lg font-semibold opacity-40 mb-1 md:mb-2">Total a Cobrar</h3>
                        <p className="text-4xl md:text-6xl font-semibold tracking-tight text-text-primary mb-0 md:mb-8">${finalTotal.toLocaleString('es-AR')}</p>
                    </div>
                    {discount > 0 && (
                        <div className="hidden md:flex flex-col gap-1 bg-black/5 p-4 rounded-xl">
                            <span className="text-xs font-semibold opacity-40">Descuento aplicado</span>
                            <span className="text-2xl font-semibold text-text-primary">-${Math.round(total * (discount / 100)).toLocaleString('es-AR')}</span>
                        </div>
                    )}
                    <div className="mt-8 hidden md:block">
                        <p className="text-xs font-semibold opacity-40 mb-2">Detalles</p>
                        <div className="text-sm font-semibold flex flex-col gap-1">
                            <span>Items: {cart.length}</span>
                        </div>
                    </div>
                </div>

                <div className="flex-1 min-h-0 p-4 md:p-8 bg-background-primary-default flex flex-col overflow-y-auto">
                    {onDiscountPesos && (
                        <div className="md:hidden mb-4 flex items-center justify-between gap-3 rounded-2xl border border-border-table bg-background-secondary-default px-4 py-2.5">
                            <label htmlFor="pm-discount" className="text-xs font-semibold text-text-secondary">Descuento $ (opcional)</label>
                            <InputBase
                                id="pm-discount"
                                type="text"
                                inputMode="numeric"
                                value={discountPesos ? discountPesos.toLocaleString("es-AR") : ""}
                                onChange={(e) => onDiscountPesos(Number(e.target.value.replace(/\D/g, "")) || 0)}
                                placeholder="0"
                                size="large" className="text-right"
                            />
                        </div>
                    )}
                    <div className="flex justify-between items-center mb-4 md:mb-6">
                        <h3 className="text-lg md:text-2xl font-semibold tracking-tight">Método de Pago</h3>
                        {waiterId && (
                            <div className="flex items-center gap-2 bg-background-secondary-default px-3 py-1.5 rounded-xl border border-border-table">
                                <span className="text-xs font-semibold text-text-secondary ">Mozo</span>
                                <span className="text-xs font-semibold text-text-secondary">Enviado</span>
                            </div>
                        )}
                    </div>

                    <div className="mb-6">
                        {!selectedCustomerId ? (
                            <div className="relative">
                                <IconSearch className="pointer-events-none absolute z-10 left-4 top-1/2 -translate-y-1/2 text-text-secondary" size={16} />
                                <InputBase
                                    type="text"
                                    value={q}
                                    onChange={(e) => handleSearch(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' && results.length > 0) {
                                            const cust = results[0];
                                            setSelectedCustomerId?.(cust.id);
                                            setCustomerName?.(cust.full_name);
                                            setResults([]);
                                            setQ("");
                                            e.preventDefault();
                                        }
                                    }}
                                    placeholder={paymentMethod === "CUENTA_CORRIENTE" ? "Buscá el cliente por nombre o teléfono" : "Vincular cliente (opcional)"}
                                    size="large" fieldClassName="w-full pl-11"
                                />
                                {isSearching && <IconLoader2 className="absolute right-4 top-1/3 h-4 w-4 animate-spin text-text-secondary" />}
                                {results.length > 0 && (
                                    <div className="absolute left-0 right-0 top-full mt-2 bg-background-primary-default border border-border-table rounded-2xl shadow-dropdown z-[110] overflow-hidden divide-y divide-border-table">
                                        {results.map(cust => (
                                            <button
                                                key={cust.id}
                                                type="button"
                                                onClick={() => {
                                                    setSelectedCustomerId?.(cust.id);
                                                    setCustomerName?.(cust.full_name);
                                                    setResults([]);
                                                    setQ("");
                                                }}
                                                className="w-full px-5 py-4 text-left hover:bg-background-secondary-default transition-colors flex justify-between items-center group"
                                            >
                                                <div>
                                                    <p className="font-semibold text-text-primary">{cust.full_name}</p>
                                                    <p className="text-xs text-text-secondary font-semibold ">{cust.phone || 'Sin teléfono'}</p>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    {Number(cust.coffee_stamps || 0) >= 10 && (
                                                        <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-200">☕ CAFÉ GRATIS</span>
                                                    )}
                                                </div>
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div className="space-y-2">
                                <div className="flex items-center justify-between p-4 bg-accent-700 rounded-2xl border border-accent-600 shadow-xl">
                                    <div className="flex items-center gap-4">
                                        <div className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center">
                                            <IconUser size={20} className="text-white" />
                                        </div>
                                        <div>
                                            <p className="text-sm font-semibold text-white leading-none">{linkedName || customerName}</p>
                                            <p className="text-xs font-semibold text-white/40 mt-1 ">
                                                {clienteStamps !== null ? `${Math.min(stampsConCarrito, 10)}/10 cafés` : 'Cliente Vinculado'}
                                            </p>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSelectedCustomerId?.(null);
                                            setCustomerName?.("");
                                            setClienteStamps(null);
                                        }}
                                        className="p-2 rounded-xl hover:bg-white/10 text-white/40 transition-colors"
                                    >
                                        <IconX size={18} />
                                    </button>
                                </div>
                                {cafeGratisDisponible && (
                                    <div className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-emerald-500 text-white font-semibold text-sm animate-pulse">
                                        <span className="text-xl">☕</span>
                                        <span>¡CAFÉ GRATIS! Descontá 1 café del total antes de cobrar.</span>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    <div className="flex flex-col gap-3 mb-4">
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                            <button
                                type="button"
                                onClick={() => setPaymentMethod("CASH")}
                                className={`p-4 rounded-2xl border-2 text-left transition-all ${paymentMethod === "CASH" ? "border-accent-500 bg-accent-100/5" : "border-border-table"}`}
                            >
                                <p className="font-semibold text-sm">Efectivo</p>
                                <p className="text-xs font-semibold text-text-secondary mt-0.5">Cash</p>
                            </button>
                            <button
                                type="button"
                                onClick={() => setPaymentMethod("MERCADO_PAGO")}
                                className={`p-4 rounded-2xl border-2 text-left transition-all ${paymentMethod === "MERCADO_PAGO" ? "border-sky-500 bg-sky-50" : "border-border-table"}`}
                            >
                                <p className="font-semibold text-sm">Mercado Pago</p>
                                <p className="text-xs font-semibold text-text-secondary mt-0.5">QR manual</p>
                            </button>
                            <button
                                type="button"
                                onClick={() => setPaymentMethod("SANTANDER_RIO")}
                                className={`p-4 rounded-2xl border-2 text-left transition-all ${paymentMethod === "SANTANDER_RIO" ? "border-red-500 bg-red-50" : "border-border-table"}`}
                            >
                                <p className="font-semibold text-sm">Santander</p>
                                <p className="text-xs font-semibold text-text-secondary mt-0.5">Río</p>
                            </button>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <button
                                type="button"
                                onClick={() => setPaymentMethod("CUENTA_CORRIENTE")}
                                className={`p-4 rounded-2xl border-2 text-left transition-all ${paymentMethod === "CUENTA_CORRIENTE" ? "border-orange-500 bg-orange-50" : "border-border-table"}`}
                            >
                                <p className="font-semibold text-sm">Cta. Corriente</p>
                                <p className="text-xs font-semibold text-text-secondary mt-0.5">Clientes</p>
                            </button>
                            <button
                                type="button"
                                onClick={() => setWillPrintFactura(v => !v)}
                                className={`p-4 rounded-2xl border-2 text-left transition-all ${willPrintFactura ? "border-purple-500 bg-purple-50" : "border-border-table"}`}
                            >
                                <p className="font-semibold text-sm">Factura C</p>
                                <p className="text-xs font-semibold text-text-secondary mt-0.5">
                                    <span className="md:hidden">{willPrintFactura ? "✓ Se factura" : "No se factura"}</span>
                                    <span className="hidden md:inline">{willPrintFactura ? "✓ Activo" : "Imprimir"}</span>
                                </p>
                            </button>
                        </div>
                    </div>

                    <div className="flex-1 min-h-[72px] md:min-h-[96px] bg-background-secondary-default rounded-2xl p-3 md:p-8 flex items-center justify-center border border-border-table mb-4 overflow-y-auto">
                        {paymentMethod === "CASH" && (
                            <input
                                type="number"
                                placeholder={Math.round(finalTotal).toString()}
                                inputMode="numeric"
                                className="text-4xl font-semibold text-center bg-transparent outline-none w-full"
                                autoFocus={typeof window !== "undefined" && window.innerWidth >= 768}
                            />
                        )}
                        {paymentMethod === "MERCADO_PAGO" && (
                            <div className="text-center space-y-2">
                                <p className="text-4xl">📱</p>
                                <p className="text-sm font-semibold text-sky-600 ">Mercado Pago</p>
                                <p className="text-xs font-semibold text-text-secondary">Cobrá con tu QR y confirmá cuando el cliente pague.</p>
                                {cafeGratisDisponible && (
                                    <p className="text-xs font-semibold text-emerald-600 bg-emerald-50 px-3 py-2 rounded-xl mt-2">☕ Café gratis — aplicá el descuento en MP antes de cobrar</p>
                                )}
                            </div>
                        )}
                        {paymentMethod === "SANTANDER_RIO" && (
                            <div className="text-center">
                                <p className="text-sm font-semibold text-red-600 mb-2">Santander Río</p>
                                <p className="text-xs font-semibold text-text-secondary">Verificá el comprobante o el ingreso en la cuenta antes de confirmar.</p>
                            </div>
                        )}
                        {paymentMethod === "CUENTA_CORRIENTE" && (
                            <div className="text-center">
                                <p className="text-sm font-semibold text-orange-600 mb-2">Cuenta Corriente</p>
                                {selectedCustomerId ? (
                                    <div className="bg-orange-50 border border-orange-200 rounded-2xl px-5 py-3 mt-2">
                                        <p className="text-xs font-semibold text-orange-400 mb-0.5">Se carga a</p>
                                        <p className="text-lg font-semibold text-orange-700">{linkedName || customerName}</p>
                                        <p className="text-xs font-semibold text-orange-400 mt-1">El total se suma al saldo pendiente</p>
                                    </div>
                                ) : (
                                    <p className="text-xs font-semibold text-red-400">Elegí el cliente de la lista de arriba para continuar.</p>
                                )}
                            </div>
                        )}
                    </div>

                    <div className="flex gap-3 mt-2 sticky bottom-0 -mx-4 px-4 pt-2 pb-1 bg-background-primary-default md:static md:mx-0 md:px-0 md:pt-0 md:pb-0">
                        <Button
                            type="button"
                            onClick={onClose}
                            variant="secondary" size="large" className="flex-1"
                        >
                            Volver
                        </Button>
                        <button
                            type="submit"
                            disabled={isFinishing || needsCustomer}
                            className={`flex-[2] py-4 rounded-2xl font-semibold hover:scale-[1.02] disabled:opacity-20 shadow-xl transition-all ${
                                needsCustomer
                                ? "bg-background-tertiary-default text-text-secondary cursor-not-allowed"
                                : "bg-accent-600 text-accent-200"
                            }`}
                        >
                            {isFinishing ? "..." : (needsCustomer ? "Elegí el cliente" : <><span className="md:hidden">Cobrar y cerrar</span><span className="hidden md:inline">Confirmar Venta</span></>)}
                        </button>
                    </div>
                </div>
                </form>
            </motion.div>
        </div>
    );
}
