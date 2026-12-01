"use client";

import { Button } from "@/components/ui/button";
import { Choice } from "@/components/ui/choice";
import { formatARS } from "@/lib/format";
import { controlClass } from "@/components/ui/field";
import { cn } from "@/lib/utils";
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
            <div className="absolute inset-0 bg-black/60" onClick={onClose} />
            <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                className="relative bg-white w-full max-w-5xl max-h-[96dvh] rounded-card overflow-hidden shadow-2xl flex flex-col md:flex-row"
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
                <div className="flex shrink-0 items-center justify-between gap-4 bg-brand px-5 py-4 text-cream md:w-1/3 md:flex-col md:items-start md:justify-center md:p-7">
                    <h3 className="text-xl font-bold">Total a cobrar</h3>
                    <p className="break-words font-display text-4xl font-bold tabular-nums lg:text-5xl">{formatARS(finalTotal)}</p>
                    {discount > 0 && <p className="hidden text-lg md:block">Descuento: {formatARS(Math.round(total * (discount / 100)))}</p>}
                </div>

                <div className="flex-1 min-h-0 p-4 md:p-8 bg-white flex flex-col overflow-y-auto">
                    {onDiscountPesos && (
                        <div className="md:hidden mb-4 flex items-center justify-between gap-3 rounded-2xl border border-gray-100 bg-gray-50 px-4 py-2.5">
                            <label htmlFor="pm-discount" className="text-xs font-black text-gray-500">Descuento $ (opcional)</label>
                            <input
                                id="pm-discount"
                                type="text"
                                inputMode="numeric"
                                value={discountPesos ? discountPesos.toLocaleString("es-AR") : ""}
                                onChange={(e) => onDiscountPesos(Number(e.target.value.replace(/\D/g, "")) || 0)}
                                placeholder="0"
                                className={cn(controlClass, "min-h-12 text-base w-28 text-right")}
                            />
                        </div>
                    )}
                    <div className="flex justify-between items-center mb-4 md:mb-6">
                        <h3 className="text-xl font-bold md:text-2xl">¿Cómo paga?</h3>
                        {waiterId && (
                            <div className="flex items-center gap-2 bg-gray-50 px-3 py-1.5 rounded-xl border border-gray-100">
                                <span className="text-xs font-black text-gray-400">Mozo</span>
                                <span className="text-xs font-bold text-gray-700">Enviado</span>
                            </div>
                        )}
                    </div>

                    <div className="mb-6">
                        {!selectedCustomerId ? (
                            <div className="relative">
                                <IconSearch className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                                <input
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
                                    className={cn(controlClass, "min-h-12 text-base pl-11")}
                                />
                                {isSearching && <IconLoader2 className="absolute right-4 top-1/3 h-4 w-4 animate-spin text-gray-400" />}
                                {results.length > 0 && (
                                    <div className="absolute left-0 right-0 top-full mt-2 bg-white border border-gray-100 rounded-2xl shadow-2xl z-[110] overflow-hidden divide-y divide-gray-50">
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
                                                className="w-full px-5 py-4 text-left hover:bg-gray-50 transition-colors flex justify-between items-center group"
                                            >
                                                <div>
                                                    <p className="font-bold text-gray-900">{cust.full_name}</p>
                                                    <p className="text-xs text-gray-400 font-black">{cust.phone || 'Sin teléfono'}</p>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    {Number(cust.coffee_stamps || 0) >= 10 && (
                                                        <span className="text-xs font-black text-ok bg-ok-soft px-2 py-1 rounded-lg border border-ok/40">Café gratis</span>
                                                    )}
                                                    {Number(cust.balance || 0) > 0 && (
                                                        <span className="text-xs font-black text-bad bg-bad-soft px-2 py-1 rounded-lg border border-bad/40">Debe ${Number(cust.balance).toLocaleString('es-AR')}</span>
                                                    )}
                                                </div>
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div className="space-y-2">
                                <div className="flex items-center justify-between p-4 bg-brand rounded-2xl border border-brand shadow-xl">
                                    <div className="flex items-center gap-4">
                                        <div className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center">
                                            <IconUser size={20} className="text-white" />
                                        </div>
                                        <div>
                                            <p className="text-sm font-black text-white leading-none">{linkedName || customerName}</p>
                                            <p className="text-xs font-bold text-cream mt-1">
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
                                        className="p-2 rounded-xl hover:bg-white/10 text-cream transition-colors"
                                    >
                                        <IconX size={18} />
                                    </button>
                                </div>
                                {cafeGratisDisponible && (
                                    <div className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-ok text-white font-black text-sm">
                                                                                <span>¡Café gratis! Descontá 1 café del total antes de cobrar.</span>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    <div className="flex flex-col gap-3 mb-4">
                        <Choice
                            label="Medio de pago"
                            columns={2}
                            value={paymentMethod}
                            onChange={setPaymentMethod}
                            options={[
                                { id: "CASH", label: "Efectivo" },
                                { id: "MERCADO_PAGO", label: "Mercado Pago" },
                                { id: "SANTANDER_RIO", label: "Santander" },
                                { id: "CUENTA_CORRIENTE", label: "Cuenta corriente" },
                            ]}
                        />
                        <div>
                            <Button block variant={willPrintFactura ? "primary" : "soft"} aria-pressed={willPrintFactura} onClick={() => setWillPrintFactura(v => !v)}>
                                Factura C: {willPrintFactura ? "sí" : "no"}
                            </Button>
                        </div>
                    </div>

                    <div className="flex-1 min-h-[72px] md:min-h-[96px] bg-gray-50 rounded-3xl p-3 md:p-8 flex items-center justify-center border border-gray-100 mb-4 overflow-y-auto">
                        {paymentMethod === "CASH" && (
                            <input
                                type="number"
                                placeholder={Math.round(finalTotal).toString()}
                                inputMode="numeric"
                                className="text-4xl font-black text-center bg-transparent outline-none w-full"
                                autoFocus={typeof window !== "undefined" && window.innerWidth >= 768}
                            />
                        )}
                        {paymentMethod === "MERCADO_PAGO" && (
                            <div className="text-center space-y-2">
                                                                <p className="text-sm font-black text-brand">Mercado Pago</p>
                                <p className="text-xs font-semibold text-gray-400">Cobrá con tu QR y confirmá cuando el cliente pague.</p>
                                {cafeGratisDisponible && (
                                    <p className="text-xs font-bold text-ok bg-ok-soft px-3 py-2 rounded-xl mt-2">Café gratis: aplicá el descuento en MP antes de cobrar</p>
                                )}
                            </div>
                        )}
                        {paymentMethod === "SANTANDER_RIO" && (
                            <div className="text-center">
                                <p className="text-sm font-bold text-ink mb-2">Santander Río</p>
                                <p className="text-xs font-semibold text-gray-400">Verificá el comprobante o el ingreso en la cuenta antes de confirmar.</p>
                            </div>
                        )}
                        {paymentMethod === "CUENTA_CORRIENTE" && (
                            <div className="text-center">
                                <p className="text-sm font-bold text-ink mb-2">Cuenta Corriente</p>
                                {selectedCustomerId ? (
                                    <div className="bg-gold-soft rounded-control px-5 py-3 mt-2">
                                        <p className="text-xs font-bold text-ink mb-0.5">Se carga a</p>
                                        <p className="text-lg font-bold text-ink">{linkedName || customerName}</p>
                                        <p className="text-xs font-semibold text-ink mt-1">El total se suma al saldo pendiente</p>
                                    </div>
                                ) : (
                                    <p className="text-xs font-semibold text-bad">Elegí el cliente de la lista de arriba para continuar.</p>
                                )}
                            </div>
                        )}
                    </div>

                    <div className="flex gap-3 mt-2 sticky bottom-0 -mx-4 px-4 pt-2 pb-1 bg-white md:static md:mx-0 md:px-0 md:pt-0 md:pb-0">
                        <Button variant="soft" className="flex-1" onClick={onClose}>Volver</Button>
                        <Button type="submit" className="flex-[2]" loading={isFinishing} disabled={needsCustomer}>
                            {needsCustomer ? "Elegí el cliente" : "Cobrar y cerrar"}
                        </Button>
                    </div>
                </div>
                </form>
            </motion.div>
        </div>
    );
}
