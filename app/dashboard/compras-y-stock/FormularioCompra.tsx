"use client";

import { NativeSelect } from "@/components/base/select/native-select";
import { InputBase } from "@/components/base/input/input";
import { Button } from "@/components/base/buttons/button";
import { useState } from "react";
import { useInsumosByProveedor, useRegistrarCompra, useCreateInsumo } from "@/lib/hooks/use-compras-stock";
import { IconShoppingCart, IconFileInvoice, IconCash, IconCreditCard, IconPlus, IconX, IconCheck, IconSearch, IconBuildingStore } from "@tabler/icons-react";
import { motion, AnimatePresence } from "framer-motion";
import { InvoiceCaptureQr } from "@/components/dashboard/InvoiceCaptureQr";

interface Proveedor {
    id: string;
    nombre: string;
    cuit: string | null;
    saldo_cc: number;
}

interface CompraItem {
    insumo_id: string;
    nombre: string;
    cantidad: string;
    precio_unitario: string;
    unidad: string;
}

export function FormularioCompra({ proveedores }: { proveedores: Proveedor[] }) {
    const [open, setOpen] = useState(false);
    const [proveedorId, setProveedorId] = useState("");
    const [cuit, setCuit] = useState("");
    const [numFactura, setNumFactura] = useState("");
    const [metodoPago, setMetodoPago] = useState<'efectivo' | 'cuenta_corriente' | 'mercado_pago' | 'transferencia'>('efectivo');
    const [items, setItems] = useState<CompraItem[]>([]);
    const [searchInsumo, setSearchInsumo] = useState("");

    const { data: insumosProveedor = [] } = useInsumosByProveedor(proveedorId || null);
    const registrarCompra = useRegistrarCompra();
    const createInsumo = useCreateInsumo();

    const proveedorSeleccionado = proveedores.find(p => p.id === proveedorId);

    const handleSelectProveedor = (id: string) => {
        setProveedorId(id);
        setItems([]);
        const prov = proveedores.find(p => p.id === id);
        if (prov?.cuit) setCuit(prov.cuit);
        else setCuit("");
    };

    const addItem = (insumo: any) => {
        if (items.find(i => i.insumo_id === insumo.id)) return;
        setItems(prev => [...prev, {
            insumo_id: insumo.id,
            nombre: insumo.nombre,
            cantidad: "",
            precio_unitario: insumo.precio_ultima_compra?.toString() || "",
            unidad: insumo.unidad
        }]);
        setSearchInsumo("");
    };

    const updateItem = (idx: number, field: string, value: string) => {
        setItems(prev => prev.map((item, i) => i === idx ? { ...item, [field]: value } : item));
    };

    const removeItem = (idx: number) => {
        setItems(prev => prev.filter((_, i) => i !== idx));
    };

    const total = items.reduce((sum, item) => {
        const cant = parseFloat(item.cantidad) || 0;
        const precio = parseFloat(item.precio_unitario) || 0;
        return sum + (cant * precio);
    }, 0);

    const handleSubmit = async () => {
        const validItems = items.filter(i => parseFloat(i.cantidad) > 0 && parseFloat(i.precio_unitario) >= 0);
        if (!proveedorId || validItems.length === 0) {
            alert('Seleccioná un proveedor y cargá al menos un item');
            return;
        }

        try {
            await registrarCompra.mutateAsync({
                proveedor_id: proveedorId,
                numero_factura: numFactura || undefined,
                metodo_pago: metodoPago,
                items: validItems.map(i => ({
                    insumo_id: i.insumo_id,
                    cantidad: parseFloat(i.cantidad),
                    precio_unitario: parseFloat(i.precio_unitario)
                }))
            });
            alert('Compra registrada ✅ Stock actualizado');
            setOpen(false);
            setProveedorId("");
            setItems([]);
            setNumFactura("");
            setCuit("");
        } catch (err: any) {
            alert('Error: ' + err.message);
        }
    };

    const handleCrearInsumo = async () => {
        if (!searchInsumo.trim() || !proveedorId) return;
        try {
            const result = await createInsumo.mutateAsync({
                nombre: searchInsumo.trim(),
                unidad: 'un',
                proveedor_id: proveedorId,
                categoria: 'General'
            });
            if (result?.[0]) addItem(result[0]);
        } catch (err: any) {
            alert('Error: ' + err.message);
        }
    };

    const filteredInsumos = insumosProveedor.filter((ins: any) =>
        ins.nombre.toLowerCase().includes(searchInsumo.trim().toLowerCase()) &&
        !items.find(i => i.insumo_id === ins.id)
    );

    return (
        <section className="mb-10">
            {!open ? (
                <div className="flex flex-col gap-3 sm:flex-row">
                <button onClick={() => setOpen(true)} className="flex-1 p-8 rounded-2xl border-2 border-dashed border-border-table hover:border-accent-600 hover:bg-accent-600 hover:text-white transition-all group flex items-center justify-center gap-4">
                    <div className="w-14 h-14 rounded-2xl bg-background-secondary-default group-hover:bg-white/20 flex items-center justify-center transition-all">
                        <IconShoppingCart size={28} className="text-text-secondary group-hover:text-white" />
                    </div>
                    <div className="text-left">
                        <p className="font-semibold text-lg tracking-tight">Registrar Compra</p>
                        <p className="text-xs font-semibold opacity-60">Cargar factura de proveedor</p>
                    </div>
                </button>
                <div className="flex items-center justify-center"><InvoiceCaptureQr /></div>
                </div>
            ) : (
                <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-background-primary-default rounded-2xl border border-border-table shadow-xl p-8 md:p-10"
                >
                    <div className="flex items-center justify-between mb-8">
                        <div>
                            <h2 className="text-2xl font-semibold tracking-tight">Nueva Compra</h2>
                            <p className="text-xs font-semibold text-text-secondary ">Formulario transaccional</p>
                        </div>
                        <div className="flex items-center gap-2"><InvoiceCaptureQr /><button onClick={() => setOpen(false)} className="w-10 h-10 rounded-xl bg-background-secondary-default flex items-center justify-center hover:bg-red-50 hover:text-red-500 transition-all"><IconX size={18} /></button></div>
                    </div>

                    {/* Cabecera */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8 p-6 rounded-2xl bg-background-secondary-default/80 border border-border-table">
                        <div>
                            <label className="block text-xs font-semibold text-text-secondary mb-2">Proveedor *</label>
                            <div className="flex gap-2">
                                <NativeSelect value={proveedorId} onChange={e => handleSelectProveedor(e.target.value)} className="flex-1">
                                    <option value="">Seleccionar...</option>
                                    {proveedores.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                                </NativeSelect>
                                <button 
                                    type="button"
                                    onClick={() => window.dispatchEvent(new CustomEvent('open-provider-modal'))}
                                    className="w-12 h-12 rounded-xl bg-background-primary-default flex items-center justify-center text-text-secondary hover:bg-accent-600 hover:text-white transition-all shadow-sm"
                                    title="Nuevo Proveedor"
                                >
                                    <IconPlus size={18} />
                                </button>
                            </div>
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-text-secondary mb-2">Nro Factura</label>
                            <InputBase type="text" value={numFactura} onChange={e => setNumFactura(e.target.value)} placeholder="Ej: 0001-00012345" size="large" fieldClassName="w-full" />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-text-secondary mb-2">CUIT (opcional)</label>
                            <InputBase type="text" value={cuit} onChange={e => setCuit(e.target.value)} placeholder="20-12345678-9" size="large" fieldClassName="w-full" />
                        </div>
                    </div>

                    {/* Método de Pago */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
                        <button onClick={() => setMetodoPago('efectivo')} className={`h-14 rounded-2xl font-semibold text-xs flex items-center justify-center gap-2 transition-all border-2 ${metodoPago === 'efectivo' ? 'border-emerald-500 bg-emerald-50 text-emerald-700' : 'border-border-table bg-background-primary-default text-text-secondary'}`}>
                            <IconCash size={16} /> Efectivo
                        </button>
                        <button onClick={() => setMetodoPago('mercado_pago')} className={`h-14 rounded-2xl font-semibold text-xs flex items-center justify-center gap-2 transition-all border-2 ${metodoPago === 'mercado_pago' ? 'border-sky-500 bg-sky-50 text-sky-700' : 'border-border-table bg-background-primary-default text-text-secondary'}`}>
                            <IconCreditCard size={16} /> Mercado Pago
                        </button>
                        <button onClick={() => setMetodoPago('transferencia')} className={`h-14 rounded-2xl font-semibold text-xs flex items-center justify-center gap-2 transition-all border-2 ${metodoPago === 'transferencia' ? 'border-purple-500 bg-purple-50 text-purple-700' : 'border-border-table bg-background-primary-default text-text-secondary'}`}>
                            <IconBuildingStore size={16} /> Santander
                        </button>
                        <button onClick={() => setMetodoPago('cuenta_corriente')} className={`h-14 rounded-2xl font-semibold text-xs flex items-center justify-center gap-2 transition-all border-2 ${metodoPago === 'cuenta_corriente' ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-border-table bg-background-primary-default text-text-secondary'}`}>
                            <IconFileInvoice size={16} /> Cta. Cte.
                        </button>
                    </div>

                    {/* Items */}
                    {proveedorId && (
                        <>
                            <div className="relative mb-4">
                                <IconSearch className="pointer-events-none absolute z-10 left-4 top-1/2 -translate-y-1/2 text-text-tertiary" size={18} />
                                <InputBase
                                    type="text"
                                    value={searchInsumo}
                                    onChange={e => setSearchInsumo(e.target.value)}
                                    onFocus={() => {
                                        // Forzar el estado para abrir el dropdown
                                        if (!searchInsumo) setSearchInsumo(" ");
                                    }}
                                    onBlur={() => {
                                        // Si quedó en espacio, lo limpiamos al salir
                                        setTimeout(() => {
                                            if (searchInsumo === " ") setSearchInsumo("");
                                        }, 200);
                                    }}
                                    placeholder="Buscar o agregar insumo..."
                                    size="large" fieldClassName="w-full pl-12"
                                />
                                {searchInsumo !== "" && (
                                    <div className="absolute z-50 w-full mt-1 bg-background-primary-default rounded-xl shadow-dropdown max-h-48 overflow-y-auto border border-border-table p-2">
                                        {filteredInsumos.map((ins: any) => (
                                            <div key={ins.id} onMouseDown={() => addItem(ins)} className="p-3 hover:bg-background-secondary-default rounded-lg cursor-pointer flex justify-between items-center">
                                                <span className="font-semibold text-sm">{ins.nombre}</span>
                                                <span className="text-xs text-text-secondary font-semibold ">{ins.unidad}</span>
                                            </div>
                                        ))}
                                        {searchInsumo.trim().length > 0 && (
                                            <div onMouseDown={handleCrearInsumo} className="p-3 mt-1 bg-emerald-50 hover:bg-emerald-100 rounded-lg cursor-pointer text-center border border-dashed border-emerald-200">
                                                <span className="text-xs font-semibold text-emerald-700 ">
                                                    <IconPlus size={12} className="inline mr-1" /> Crear &quot;{searchInsumo.trim()}&quot;
                                                </span>
                                            </div>
                                        )}
                                        {searchInsumo === " " && filteredInsumos.length === 0 && (
                                            <div className="p-3 text-center">
                                                <span className="text-xs font-semibold text-text-secondary">No hay insumos creados para este proveedor. Escribí para crear uno.</span>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>

                            {items.length > 0 && (
                                <div className="space-y-3 mb-8">
                                    {items.map((item, idx) => (
                                        <div key={item.insumo_id} className="grid grid-cols-12 gap-3 items-center bg-background-secondary-default/50 p-4 rounded-xl">
                                            <div className="col-span-5 md:col-span-6">
                                                <p className="font-semibold text-sm text-text-primary">{item.nombre}</p>
                                                <p className="text-xs font-semibold text-text-secondary ">{item.unidad}</p>
                                            </div>
                                            <div className="col-span-3 md:col-span-2 relative">
                                                <label className="absolute -top-3 left-0 w-full text-center text-xs font-semibold text-text-secondary ">CANTIDAD</label>
                                                <InputBase type="number" step="0.01" value={item.cantidad} onChange={e => updateItem(idx, 'cantidad', e.target.value)} placeholder="Cant" size="large" fieldClassName="w-full mt-1" className="text-center" />
                                            </div>
                                            <div className="col-span-3 md:col-span-3 relative">
                                                <label className="absolute -top-3 left-0 w-full text-center text-xs font-semibold text-text-secondary ">PRECIO UNIDAD</label>
                                                <InputBase type="number" step="0.01" value={item.precio_unitario} onChange={e => updateItem(idx, 'precio_unitario', e.target.value)} placeholder="$/u" size="large" fieldClassName="w-full mt-1" className="text-center" />
                                            </div>
                                            <div className="col-span-1 pt-1">
                                                <button onClick={() => removeItem(idx)} className="w-8 h-8 rounded-lg flex items-center justify-center text-red-400 hover:bg-red-50">
                                                    <IconX size={14} />
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {items.length === 0 && (
                                <div className="mb-8 p-6 rounded-xl bg-background-secondary-default text-center">
                                    <p className="text-sm font-semibold text-text-secondary">Buscá y agregá insumos de {proveedorSeleccionado?.nombre}</p>
                                </div>
                            )}
                        </>
                    )}

                    {/* Footer */}
                    <div className="flex items-center justify-between pt-6 border-t border-border-table">
                        <div>
                            <p className="text-xs font-semibold text-text-secondary ">Total Compra</p>
                            <p className="text-3xl font-semibold text-text-primary">${total.toLocaleString('es-AR')}</p>
                        </div>
                        <Button
                            onClick={handleSubmit}
                            disabled={!proveedorId || items.length === 0 || registrarCompra.isPending}
                            variant="primary" size="large" type="submit"
                        >
                            <IconCheck size={18} />
                            {registrarCompra.isPending ? 'Procesando...' : 'Confirmar Compra'}
                        </Button>
                    </div>
                </motion.div>
            )}
        </section>
    );
}
