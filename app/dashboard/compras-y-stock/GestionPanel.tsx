"use client";

import { InputBase } from "@/components/base/input/input";
import { Button } from "@/components/base/buttons/button";
import { NativeSelect } from "@/components/base/select/native-select";
import { useState, useMemo, useEffect } from "react";
import { usePagarSaldoProveedor, useUpdateGastoFijo, useCreateGastoFijo, useDeleteGastoFijo, useCompras, useCreateProveedor, useUpdateProveedor } from "@/lib/hooks/use-compras-stock";
import { IconPackage, IconUsers, IconSearch, IconAlertTriangle, IconCoin, IconReceipt, IconPlus, IconX, IconEdit, IconTrash, IconDownload, IconShoppingCart, IconChevronDown } from "@tabler/icons-react";
import { motion, AnimatePresence } from "framer-motion";

interface Proveedor { id: string; nombre: string; cuit: string | null; saldo_cc: number; telefono: string | null; }
interface Insumo { id: string; nombre: string; unidad: string; stock_actual: number; stock_minimo: number; precio_ultima_compra: number; categoria: string; proveedores: { id: string; nombre: string } | null; }
interface Gasto { id: string; nombre: string; monto: number; fecha_vencimiento: string; estado: string; categoria: string; }

export function GestionPanel({ proveedores, insumos, gastos }: { proveedores: Proveedor[]; insumos: Insumo[]; gastos: Gasto[] }) {
    const [tab, setTab] = useState<'insumos' | 'proveedores' | 'compras' | 'gastos'>('insumos');
    const [search, setSearch] = useState("");
    const [catFilter, setCatFilter] = useState("Todos");
    const [pagoModal, setPagoModal] = useState<Proveedor | null>(null);
    const [montoPago, setMontoPago] = useState("");
    const [motivoPago, setMotivoPago] = useState("");
    const [metodoPago, setMetodoPago] = useState<'Efectivo' | 'Transferencia'>('Efectivo');
    const [gastoModal, setGastoModal] = useState<Partial<Gasto> | null>(null);
    const [proveedorModal, setProveedorModal] = useState<Partial<Proveedor> | null>(null);
    const [openInsumoGroups, setOpenInsumoGroups] = useState<Record<string, boolean>>({ "Bajo stock": true });
    const [openProveedorGroups, setOpenProveedorGroups] = useState<Record<string, boolean>>({ deuda: true, alDia: false });

    const { data: compras = [] } = useCompras();
    const pagarSaldo = usePagarSaldoProveedor();
    const updateGasto = useUpdateGastoFijo();
    const createGasto = useCreateGastoFijo();
    const deleteGasto = useDeleteGastoFijo();
    const createProveedor = useCreateProveedor();
    const updateProveedor = useUpdateProveedor();

    const categorias = useMemo(() => {
        const cats = new Set(insumos.map((i: any) => i.categoria || 'General'));
        return ['Todos', ...Array.from(cats).sort()];
    }, [insumos]);

    useEffect(() => {
        const handleOpenProvider = () => {
            setTab('proveedores');
            setProveedorModal({ nombre: '', cuit: '', telefono: '' });
        };
        const handleOpenGasto = () => {
            setTab('gastos');
            setGastoModal({ nombre: '', monto: 0, fecha_vencimiento: new Date().toISOString().split('T')[0], categoria: 'normal' });
        };

        window.addEventListener('open-provider-modal', handleOpenProvider);
        window.addEventListener('open-gasto-modal', handleOpenGasto);

        const handleEscape = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                if (pagoModal) setPagoModal(null);
                else if (gastoModal) setGastoModal(null);
                else if (proveedorModal) setProveedorModal(null);
            }
        };
        window.addEventListener('keydown', handleEscape);

        return () => {
            window.removeEventListener('open-provider-modal', handleOpenProvider);
            window.removeEventListener('open-gasto-modal', handleOpenGasto);
            window.removeEventListener('keydown', handleEscape);
        };
    }, [pagoModal, gastoModal, proveedorModal]);

    const filtered = useMemo(() => {
        return insumos.filter((i: any) => {
            const matchSearch = i.nombre.toLowerCase().includes(search.toLowerCase());
            const matchCat = catFilter === 'Todos' || i.categoria === catFilter;
            return matchSearch && matchCat;
        });
    }, [insumos, search, catFilter]);

    const filteredProveedores = useMemo(() => {
        return proveedores.filter(p => p.nombre.toLowerCase().includes(search.toLowerCase()));
    }, [proveedores, search]);

    const groupedInsumos = useMemo(() => {
        const groups: Record<string, Insumo[]> = {};
        filtered.forEach((insumo: any) => {
            const isLow = Number(insumo.stock_actual || 0) <= Number(insumo.stock_minimo || 0);
            const groupName = isLow ? "Bajo stock" : (insumo.categoria || "General");
            if (!groups[groupName]) groups[groupName] = [];
            groups[groupName].push(insumo);
        });
        return Object.entries(groups)
            .map(([name, items]) => ({
                name,
                items: [...items].sort((a: any, b: any) => String(a.nombre).localeCompare(String(b.nombre))),
                low: name === "Bajo stock",
            }))
            .sort((a, b) => Number(b.low) - Number(a.low) || a.name.localeCompare(b.name));
    }, [filtered]);

    const proveedoresConDeuda = useMemo(
        () => [...filteredProveedores]
            .filter(p => Number(p.saldo_cc || 0) > 0)
            .sort((a, b) => Number(b.saldo_cc || 0) - Number(a.saldo_cc || 0)),
        [filteredProveedores]
    );

    const proveedoresAlDia = useMemo(
        () => [...filteredProveedores]
            .filter(p => Number(p.saldo_cc || 0) <= 0)
            .sort((a, b) => a.nombre.localeCompare(b.nombre)),
        [filteredProveedores]
    );

    const toggleInsumoGroup = (name: string) => {
        setOpenInsumoGroups(prev => ({ ...prev, [name]: !(prev[name] ?? name === "Bajo stock") }));
    };

    const toggleProveedorGroup = (name: "deuda" | "alDia") => {
        setOpenProveedorGroups(prev => ({ ...prev, [name]: !prev[name] }));
    };

    const handlePago = async () => {
        if (!pagoModal || !montoPago) return;
        try {
            const motivoFinal = `${motivoPago || 'Pago a cuenta'} (${metodoPago})`;
            await pagarSaldo.mutateAsync({ id: pagoModal.id, monto: parseFloat(montoPago), motivo: motivoFinal });
            alert('Pago registrado ✅');
            setPagoModal(null);
            setMontoPago("");
            setMotivoPago("");
        } catch (err: any) {
            alert('Error: ' + err.message);
        }
    };

    const handleSaveGasto = async () => {
        if (!gastoModal?.nombre || !gastoModal?.monto || !gastoModal?.fecha_vencimiento) return;
        try {
            if (gastoModal.id) {
                await updateGasto.mutateAsync({
                    id: gastoModal.id,
                    nombre: gastoModal.nombre,
                    monto: parseFloat(gastoModal.monto.toString()),
                    fecha_vencimiento: gastoModal.fecha_vencimiento,
                    categoria: gastoModal.categoria
                } as any);
            } else {
                await createGasto.mutateAsync({
                    nombre: gastoModal.nombre,
                    monto: parseFloat(gastoModal.monto.toString()),
                    fecha_vencimiento: gastoModal.fecha_vencimiento,
                    categoria: gastoModal.categoria || 'normal'
                });
            }
            setGastoModal(null);
        } catch (err: any) {
            alert('Error: ' + err.message);
        }
    };

    const handleSaveProveedor = async () => {
        if (!proveedorModal?.nombre) return;
        try {
            if (proveedorModal.id) {
                await updateProveedor.mutateAsync({
                    id: proveedorModal.id,
                    nombre: proveedorModal.nombre,
                    cuit: proveedorModal.cuit || undefined,
                    telefono: proveedorModal.telefono || undefined,
                });
            } else {
                await createProveedor.mutateAsync({
                    nombre: proveedorModal.nombre,
                    cuit: proveedorModal.cuit || undefined,
                    telefono: proveedorModal.telefono || undefined,
                });
            }
            setProveedorModal(null);
        } catch (err: any) {
            alert('Error: ' + err.message);
        }
    };

    const handleDeleteGasto = async (id: string) => {
        if (!confirm('¿Seguro que querés eliminar este gasto?')) return;
        try {
            await deleteGasto.mutateAsync(id);
        } catch (err: any) {
            alert('Error: ' + err.message);
        }
    };

    const handleExport = () => {
        let csv = "";
        let filename = "";

        if (tab === 'insumos') {
            filename = "insumos.csv";
            csv = "Nombre;Proveedor;Categoria;Stock;Minimo;Unidad;Precio Ultima Compra\n";
            filtered.forEach((i: any) => {
                csv += `"${i.nombre}";"${i.proveedores?.nombre || ''}";"${i.categoria}";${i.stock_actual};${i.stock_minimo};"${i.unidad}";${i.precio_ultima_compra}\n`;
            });
        } else if (tab === 'proveedores') {
            filename = "proveedores.csv";
            csv = "Nombre;CUIT;Telefono;Saldo CC\n";
            filteredProveedores.forEach((p: any) => {
                csv += `"${p.nombre}";"${p.cuit || ''}";"${p.telefono || ''}";${p.saldo_cc || 0}\n`;
            });
        } else if (tab === 'compras') {
            filename = "compras.csv";
            csv = "Fecha;Proveedor;Factura;Metodo;Total\n";
            compras.forEach((c: any) => {
                const metodo = c.metodo_pago === 'cuenta_corriente' ? 'Cta. Cte.' : 
                               c.metodo_pago === 'mercado_pago' ? 'Mercado Pago' :
                               c.metodo_pago === 'transferencia' ? 'Santander' : 'Efectivo';
                csv += `"${new Date(c.created_at).toLocaleDateString()}";"${c.proveedores?.nombre || ''}";"${c.numero_factura || ''}";"${metodo}";${c.total}\n`;
            });
        } else {
            filename = "gastos.csv";
            csv = "Nombre;Monto;Vencimiento;Estado;Prioridad\n";
            gastos.filter(g => g.nombre.toLowerCase().includes(search.toLowerCase())).forEach((g: any) => {
                csv += `"${g.nombre}";${g.monto};"${g.fecha_vencimiento}";"${g.estado}";"${g.categoria}"\n`;
            });
        }

        const blob = new Blob(["\ufeff" + csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    const totalDeuda = proveedores.reduce((sum, p) => sum + (p.saldo_cc || 0), 0);

    return (
        <section>
            <div className="flex items-center gap-3 mb-6">
                <div className="w-10 h-10 rounded-2xl bg-background-secondary-default flex items-center justify-center">
                    <IconPackage size={20} className="text-text-secondary" />
                </div>
                <div>
                    <h2 className="text-lg font-semibold text-text-primary tracking-tight">Gestión</h2>
                    <p className="text-xs font-semibold text-text-secondary ">Insumos y proveedores</p>
                </div>
            </div>

            {/* Tabs */}
            <div className="flex bg-background-secondary-default/80 p-1.5 rounded-2xl border border-border-table mb-6">
                <button onClick={() => { setTab('insumos'); setSearch(""); }} className={`flex-1 py-3 rounded-xl font-semibold text-xs transition-all ${tab === 'insumos' ? 'bg-background-primary-default text-text-primary shadow-sm' : 'text-text-secondary'}`}>
                    Insumos ({insumos.length})
                </button>
                <button onClick={() => { setTab('compras'); setSearch(""); }} className={`flex-1 py-3 rounded-xl font-semibold text-xs transition-all ${tab === 'compras' ? 'bg-background-primary-default text-text-primary shadow-sm' : 'text-text-secondary'}`}>
                    Compras ({compras.length})
                </button>
                <button onClick={() => { setTab('proveedores'); setSearch(""); }} className={`flex-1 py-3 rounded-xl font-semibold text-xs transition-all ${tab === 'proveedores' ? 'bg-background-primary-default text-text-primary shadow-sm' : 'text-text-secondary'}`}>
                    Proveedores ({proveedores.length})
                </button>
                <button onClick={() => { setTab('gastos'); setSearch(""); }} className={`flex-1 py-3 rounded-xl font-semibold text-xs transition-all ${tab === 'gastos' ? 'bg-background-primary-default text-text-primary shadow-sm' : 'text-text-secondary'}`}>
                    Gastos ({gastos.length})
                </button>
            </div>

            {/* Search and Export */}
            <div className="flex gap-3 mb-6">
                <div className="relative flex-1">
                    <IconSearch className="pointer-events-none absolute z-10 left-4 top-1/2 -translate-y-1/2 text-text-tertiary" size={18} />
                    <InputBase type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder={`Buscar ${tab}...`} size="large" fieldClassName="w-full pl-12" />
                </div>
                <button
                    onClick={handleExport}
                    className="h-12 px-6 rounded-xl bg-emerald-50 text-emerald-600 font-semibold text-xs flex items-center gap-2 hover:bg-emerald-100 transition-all border border-emerald-100"
                >
                    <IconDownload size={16} /> Excel
                </button>
            </div>

            {tab === 'insumos' && (
                <>
                    {/* Category filter */}
                    <div className="flex gap-2 mb-6 overflow-x-auto no-scrollbar pb-2">
                        {categorias.map(cat => (
                            <button key={cat} onClick={() => setCatFilter(cat)} className={`shrink-0 px-4 py-2 rounded-xl text-xs font-semibold transition-all ${catFilter === cat ? 'bg-accent-600 text-white' : 'bg-background-secondary-default text-text-secondary hover:bg-background-tertiary-default'}`}>
                                {cat}
                            </button>
                        ))}
                    </div>

                    {/* Insumos por grupo */}
                    <div className="space-y-4">
                        {groupedInsumos.map(group => {
                            const isOpen = openInsumoGroups[group.name] ?? group.low;
                            const lowCount = group.items.filter((i: any) => Number(i.stock_actual || 0) <= Number(i.stock_minimo || 0)).length;
                            return (
                                <div key={group.name} className={`rounded-2xl border overflow-hidden ${group.low ? 'border-red-200 bg-red-50/40' : 'border-border-table bg-background-primary-default'}`}>
                                    <button
                                        type="button"
                                        onClick={() => toggleInsumoGroup(group.name)}
                                        className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-black/[0.02] transition-colors"
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${group.low ? 'bg-red-100 text-red-600' : 'bg-background-secondary-default text-text-secondary'}`}>
                                                {group.low ? <IconAlertTriangle size={20} /> : <IconPackage size={20} />}
                                            </div>
                                            <div className="min-w-0">
                                                <h3 className="font-semibold text-text-primary tracking-tight truncate">{group.name}</h3>
                                                <p className="text-xs font-semibold text-text-secondary ">
                                                    {group.items.length} insumo{group.items.length === 1 ? '' : 's'}
                                                    {lowCount > 0 ? ` · ${lowCount} bajo mínimo` : ''}
                                                </p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-3 shrink-0">
                                            {group.low && <span className="rounded-full bg-red-600 px-3 py-1 text-xs font-semibold text-white">Revisar</span>}
                                            <IconChevronDown className={`text-text-secondary transition-transform ${isOpen ? 'rotate-180' : ''}`} size={20} />
                                        </div>
                                    </button>

                                    <AnimatePresence initial={false}>
                                        {isOpen && (
                                            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                                                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 p-4 pt-0">
                                                    {group.items.map((insumo: any) => {
                                                        const isLow = Number(insumo.stock_actual || 0) <= Number(insumo.stock_minimo || 0);
                                                        return (
                                                            <div key={insumo.id} className={`p-5 rounded-2xl border ${isLow ? 'border-red-200 bg-background-primary-default' : 'border-border-table bg-background-secondary-default/60'} hover:shadow-md transition-all`}>
                                                                <div className="flex items-start justify-between mb-3">
                                                                    <div className="min-w-0">
                                                                        <h3 className="font-semibold text-text-primary text-sm truncate">{insumo.nombre}</h3>
                                                                        <p className="text-xs font-semibold text-text-secondary truncate">
                                                                            {insumo.proveedores?.nombre || 'Sin proveedor'} · {insumo.categoria}
                                                                        </p>
                                                                    </div>
                                                                    {isLow && <IconAlertTriangle size={16} className="text-red-500 animate-pulse shrink-0" />}
                                                                </div>
                                                                <div className="flex items-baseline gap-1">
                                                                    <span className={`text-3xl font-semibold ${isLow ? 'text-red-500' : 'text-text-primary'}`}>
                                                                        {insumo.stock_actual}
                                                                    </span>
                                                                    <span className="text-xs font-semibold text-text-secondary ">{insumo.unidad}</span>
                                                                </div>
                                                                <div className="mt-3 flex justify-between gap-3 text-xs font-semibold text-text-secondary ">
                                                                    <span>Min: {insumo.stock_minimo}</span>
                                                                    {insumo.precio_ultima_compra > 0 && (
                                                                        <span className="truncate">${insumo.precio_ultima_compra.toLocaleString('es-AR')}/{insumo.unidad}</span>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </motion.div>
                                        )}
                                    </AnimatePresence>
                                </div>
                            );
                        })}
                    </div>
                </>
            )}

            {tab === 'compras' && (
                <div className="space-y-3">
                    {compras.length === 0 ? (
                        <div className="text-center py-16 text-text-secondary font-semibold text-sm">No hay compras registradas.</div>
                    ) : compras.filter((c: any) =>
                        (c.proveedores?.nombre || '').toLowerCase().includes(search.toLowerCase()) ||
                        (c.numero_factura || '').toLowerCase().includes(search.toLowerCase())
                    ).map((c: any) => (
                        <div key={c.id} className="p-5 rounded-2xl border border-border-table bg-background-primary-default hover:shadow-sm transition-all flex items-center justify-between gap-4">
                            <div className="flex items-center gap-4">
                                <div className="w-10 h-10 rounded-xl bg-background-secondary-default flex items-center justify-center text-text-secondary">
                                    <IconShoppingCart size={18} />
                                </div>
                                <div>
                                    <p className="font-semibold text-sm text-text-primary">{c.proveedores?.nombre || 'Sin proveedor'}</p>
                                    <p className="text-xs font-semibold text-text-secondary ">
                                        {new Date(c.created_at).toLocaleDateString('es-AR')}
                                        {c.numero_factura ? ` · Fac: ${c.numero_factura}` : ''}
                                        {' · '}
                                        {c.metodo_pago === 'cuenta_corriente' ? 'Cta. Cte.' : 
                                         c.metodo_pago === 'mercado_pago' ? 'M. Pago' :
                                         c.metodo_pago === 'transferencia' ? 'Santander' : 'Efectivo'}
                                    </p>
                                </div>
                            </div>
                            <p className="font-semibold text-lg text-text-primary shrink-0">${(c.total || 0).toLocaleString('es-AR')}</p>
                        </div>
                    ))}
                </div>
            )}

            {tab === 'proveedores' && (
                <>
                    {/* Deuda Total & Add Button */}
                    <div className="flex flex-col md:flex-row gap-4 mb-6">
                        {totalDeuda > 0 && (
                            <div className="flex-1 p-6 rounded-2xl bg-red-50 border border-red-100 flex items-center justify-between">
                                <div>
                                    <p className="text-xs font-semibold text-red-400 ">Deuda Total CC</p>
                                    <p className="text-3xl font-semibold text-red-600">${totalDeuda.toLocaleString('es-AR')}</p>
                                </div>
                                <IconCoin size={32} className="text-red-300" />
                            </div>
                        )}
                        <button
                            onClick={() => setProveedorModal({ nombre: '', cuit: '', telefono: '' })}
                            className="p-6 rounded-2xl bg-accent-600 text-white flex flex-col items-center justify-center gap-2 hover:bg-accent-700 transition-all border border-accent-600 shadow-xl shadow-black/10 group"
                        >
                            <div className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center group-hover:scale-110 transition-transform">
                                <IconPlus size={24} />
                            </div>
                            <span className="font-semibold text-xs ">Nuevo Proveedor</span>
                        </button>
                    </div>

                    {/* Proveedores agrupados */}
                    <div className="space-y-4">
                        {([
                            { key: 'deuda' as const, title: 'Con deuda', items: proveedoresConDeuda, tone: 'debt' },
                            { key: 'alDia' as const, title: 'Al día', items: proveedoresAlDia, tone: 'ok' },
                        ]).map(section => {
                            const isOpen = openProveedorGroups[section.key];
                            const sectionDebt = section.items.reduce((sum, prov) => sum + Number(prov.saldo_cc || 0), 0);
                            return (
                                <div key={section.key} className={`rounded-2xl border overflow-hidden ${section.tone === 'debt' ? 'border-red-200 bg-red-50/40' : 'border-border-table bg-background-primary-default'}`}>
                                    <button
                                        type="button"
                                        onClick={() => toggleProveedorGroup(section.key)}
                                        className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-black/[0.02] transition-colors"
                                    >
                                        <div className="flex items-center gap-3">
                                            <div className={`w-11 h-11 rounded-2xl flex items-center justify-center ${section.tone === 'debt' ? 'bg-red-100 text-red-600' : 'bg-emerald-50 text-emerald-600'}`}>
                                                <IconUsers size={20} />
                                            </div>
                                            <div>
                                                <h3 className="font-semibold text-text-primary tracking-tight">{section.title}</h3>
                                                <p className="text-xs font-semibold text-text-secondary ">
                                                    {section.items.length} proveedor{section.items.length === 1 ? '' : 'es'}
                                                    {sectionDebt > 0 ? ` · $${sectionDebt.toLocaleString('es-AR')}` : ''}
                                                </p>
                                            </div>
                                        </div>
                                        <IconChevronDown className={`text-text-secondary transition-transform ${isOpen ? 'rotate-180' : ''}`} size={20} />
                                    </button>

                                    <AnimatePresence initial={false}>
                                        {isOpen && (
                                            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                                                <div className="space-y-3 p-4 pt-0">
                                                    {section.items.length === 0 ? (
                                                        <div className="rounded-2xl border border-dashed border-border-table bg-white/70 py-10 text-center text-xs font-semibold text-text-secondary">
                                                            No hay proveedores en esta sección
                                                        </div>
                                                    ) : section.items.map(prov => (
                                                        <div key={prov.id} className="p-5 rounded-2xl border border-border-table bg-background-primary-default hover:shadow-md transition-all flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                                                            <div className="flex items-center gap-4 min-w-0">
                                                                <div className={`w-12 h-12 rounded-xl flex items-center justify-center font-semibold text-lg shrink-0 ${(prov.saldo_cc || 0) > 0 ? 'bg-red-50 text-red-600' : 'bg-emerald-50 text-emerald-600'}`}>
                                                                    {prov.nombre.charAt(0)}
                                                                </div>
                                                                <div className="min-w-0">
                                                                    <h3 className="font-semibold text-text-primary truncate">{prov.nombre}</h3>
                                                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-text-secondary ">
                                                                        {prov.cuit && <span>CUIT: {prov.cuit}</span>}
                                                                        {prov.telefono && <span>Tel: {prov.telefono}</span>}
                                                                        <span>{insumos.filter((i: any) => i.proveedores?.id === prov.id).length} insumos</span>
                                                                    </div>
                                                                </div>
                                                            </div>
                                                            <div className="flex items-center justify-between gap-3 md:flex-col md:items-end">
                                                                <div className="flex gap-2">
                                                                    <button onClick={() => setProveedorModal(prov)} className="w-9 h-9 rounded-xl bg-background-secondary-default flex items-center justify-center text-text-secondary hover:bg-accent-600 hover:text-white transition-all">
                                                                        <IconEdit size={16} />
                                                                    </button>
                                                                    {(prov.saldo_cc || 0) > 0 && (
                                                                        <button onClick={() => setPagoModal(prov)} className="h-9 px-3 rounded-xl bg-emerald-50 flex items-center gap-1.5 text-emerald-600 hover:bg-emerald-600 hover:text-white transition-all text-xs font-semibold " title="Pagar saldo">
                                                                            <IconCoin size={16} /> Pagar
                                                                        </button>
                                                                    )}
                                                                </div>
                                                                {(prov.saldo_cc || 0) > 0 ? (
                                                                    <p className="text-xl font-semibold text-red-600">-${(prov.saldo_cc || 0).toLocaleString('es-AR')}</p>
                                                                ) : (
                                                                    <p className="text-sm font-semibold text-emerald-500 ">Al día</p>
                                                                )}
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </motion.div>
                                        )}
                                    </AnimatePresence>
                                </div>
                            );
                        })}
                    </div>
                </>
            )}

            {tab === 'gastos' && (
                <>
                    <div className="flex justify-end mb-4">
                        <Button
                            onClick={() => setGastoModal({ nombre: '', monto: 0, fecha_vencimiento: new Date().toISOString().split('T')[0], categoria: 'normal' })}
                            variant="primary" size="large" type="submit"
                        >
                            <IconPlus size={16} /> Agregar Gasto
                        </Button>
                    </div>
                    <div className="space-y-3">
                        {gastos.filter(g => g.nombre.toLowerCase().includes(search.toLowerCase())).map(g => (
                            <div key={g.id} className="p-4 rounded-xl border border-border-table bg-background-primary-default flex justify-between items-center hover:shadow-sm transition-all">
                                <div>
                                    <h3 className="font-semibold text-sm">{g.nombre}</h3>
                                    <p className="text-xs text-text-secondary font-semibold ">Vence: {g.fecha_vencimiento} · {g.categoria}</p>
                                </div>
                                <div className="flex items-center gap-4">
                                    <p className="font-semibold text-lg">${g.monto.toLocaleString('es-AR')}</p>
                                    <div className="flex gap-2">
                                        <button onClick={() => setGastoModal(g)} className="w-8 h-8 rounded-lg bg-background-secondary-default flex items-center justify-center text-text-secondary hover:bg-accent-600 hover:text-white transition-all">
                                            <IconEdit size={16} />
                                        </button>
                                        <button onClick={() => handleDeleteGasto(g.id)} className="w-8 h-8 rounded-lg bg-red-50 flex items-center justify-center text-red-500 hover:bg-red-500 hover:text-white transition-all">
                                            <IconTrash size={16} />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </>
            )}

            {/* Modal Pago */}
            {pagoModal && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
                    <div className="absolute inset-0 bg-black/40 " onClick={() => { setPagoModal(null); setMotivoPago(''); }} />
                    <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="relative bg-background-primary-default p-8 rounded-2xl shadow-dropdown w-full max-w-sm">
                        <h3 className="text-xl font-semibold mb-1">Abonar a {pagoModal.nombre}</h3>
                        <p className="text-sm text-text-secondary font-semibold mb-6">Deuda total: ${(pagoModal.saldo_cc || 0).toLocaleString('es-AR')}</p>
                        
                        <InputBase type="number" value={montoPago} onChange={e => setMontoPago(e.target.value)} placeholder="Monto a abonar (ej. adelanto)" size="large" fieldClassName="w-full mb-3" />
                        
                        <InputBase type="text" value={motivoPago} onChange={e => setMotivoPago(e.target.value)} placeholder="Motivo (opcional)" size="large" fieldClassName="w-full mb-6" />

                        <div className="flex gap-3">
                            <Button onClick={() => { setPagoModal(null); setMotivoPago(''); }} variant="secondary" size="large" type="submit" className="flex-1">Cancelar</Button>
                            <Button onClick={handlePago} variant="primary" size="large" type="submit" className="flex-[2]">Confirmar</Button>
                        </div>
                    </motion.div>
                </div>
            )}

            {/* Modal Gasto */}
            {gastoModal && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
                    <div className="absolute inset-0 bg-black/40 " onClick={() => setGastoModal(null)} />
                    <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="relative bg-background-primary-default p-8 rounded-2xl shadow-dropdown w-full max-w-sm">
                        <h3 className="text-xl font-semibold mb-6">{gastoModal.id ? 'Editar Gasto' : 'Nuevo Gasto'}</h3>
                        
                        <div className="space-y-4 mb-6">
                            <div>
                                <label className="block text-xs font-semibold text-text-secondary mb-1">Nombre</label>
                                <InputBase type="text" value={gastoModal.nombre} onChange={e => setGastoModal({...gastoModal, nombre: e.target.value})} size="large" fieldClassName="w-full" />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-text-secondary mb-1">Monto ($)</label>
                                <InputBase type="number" value={gastoModal.monto} onChange={e => setGastoModal({...gastoModal, monto: parseFloat(e.target.value) || 0})} size="large" fieldClassName="w-full" />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-text-secondary mb-1">Vencimiento</label>
                                <InputBase type="date" value={gastoModal.fecha_vencimiento} onChange={e => setGastoModal({...gastoModal, fecha_vencimiento: e.target.value})} size="large" fieldClassName="w-full" />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-text-secondary mb-1">Prioridad</label>
                                <NativeSelect value={gastoModal.categoria} onChange={e => setGastoModal({...gastoModal, categoria: e.target.value})} className="w-full">
                                    <option value="normal">Normal</option>
                                    <option value="urgente">Urgente</option>
                                </NativeSelect>
                            </div>
                        </div>

                        <div className="flex gap-3">
                            <Button onClick={() => setGastoModal(null)} variant="secondary" size="large" type="submit" className="flex-1">Cancelar</Button>
                            <Button onClick={handleSaveGasto} disabled={updateGasto.isPending || createGasto.isPending} variant="primary" size="large" type="submit" className="flex-[2]">Guardar</Button>
                        </div>
                    </motion.div>
                </div>
            )}

            {/* Modal Proveedor */}
            {proveedorModal && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
                    <div className="absolute inset-0 bg-black/40 " onClick={() => setProveedorModal(null)} />
                    <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="relative bg-background-primary-default p-8 rounded-2xl shadow-dropdown w-full max-w-sm">
                        <h3 className="text-xl font-semibold mb-6">{proveedorModal.id ? 'Editar Proveedor' : 'Nuevo Proveedor'}</h3>
                        
                        <div className="space-y-4 mb-6">
                            <div>
                                <label className="block text-xs font-semibold text-text-secondary mb-1">Nombre / Razón Social</label>
                                <InputBase type="text" value={proveedorModal.nombre} onChange={e => setProveedorModal({...proveedorModal, nombre: e.target.value})} size="large" fieldClassName="w-full" />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-text-secondary mb-1">CUIT (Opcional)</label>
                                <InputBase type="text" value={proveedorModal.cuit || ''} onChange={e => setProveedorModal({...proveedorModal, cuit: e.target.value})} size="large" fieldClassName="w-full" />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-text-secondary mb-1">Teléfono (Opcional)</label>
                                <InputBase type="text" value={proveedorModal.telefono || ''} onChange={e => setProveedorModal({...proveedorModal, telefono: e.target.value})} size="large" fieldClassName="w-full" />
                            </div>
                        </div>

                        <div className="flex gap-3">
                            <Button onClick={() => setProveedorModal(null)} variant="secondary" size="large" type="submit" className="flex-1">Cancelar</Button>
                            <Button onClick={handleSaveProveedor} disabled={createProveedor.isPending || updateProveedor.isPending} variant="primary" size="large" type="submit" className="flex-[2]">Guardar</Button>
                        </div>
                    </motion.div>
                </div>
            )}
        </section>
    );
}
