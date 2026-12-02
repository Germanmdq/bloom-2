"use client";

import { PasswordInput } from "@/components/base/input/password-input";
import { Button } from "@/components/base/buttons/button";
import { InputBase } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/native-select";
import { useState, useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import { motion, AnimatePresence } from "framer-motion";
import { IconUserPlus, IconTrash, IconMail, IconUser, IconCoffee, IconLoader2 } from "@tabler/icons-react";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { useEscape } from "@/lib/hooks/useEscape";

export default function StaffPage() {
    const [profiles, setProfiles] = useState<any[]>([]);
    const [deliveries, setDeliveries] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [isAdding, setIsAdding] = useState(false);
    const [isAddingDelivery, setIsAddingDelivery] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [deleteId, setDeleteId] = useState<string | null>(null);
    const [editando, setEditando] = useState<{ id: string; nombre: string; phone: string; original: string; password: string } | null>(null);
    const [guardando, setGuardando] = useState(false);
    const [newStaff, setNewStaff] = useState({ phone: "", fullName: "", role: "WAITER", password: "" });
    const [newDelivery, setNewDelivery] = useState({ name: "" });

    const supabase = createClient();

    useEscape(() => {
        setIsAdding(false);
        setIsAddingDelivery(false);
        setDeleteId(null);
        setEditando(null);
    });

    useEffect(() => {
        fetchEverything();
    }, []);

    async function fetchEverything() {
        setLoading(true);
        setError(null);
        
        // Fetch staff profiles (excluding customers)
        const { data: pData, error: pErr } = await supabase
            .from('profiles')
            .select('*')
            .eq('is_customer', false)
            .order('role', { ascending: true });

        // Fetch delivery persons
        const dResp = await fetch('/api/delivery-persons');
        const dData = await dResp.json();

        if (!pErr) setProfiles(pData || []);
        if (Array.isArray(dData)) setDeliveries(dData);
        
        setLoading(false);
    }

    async function handleAddStaff(e: React.FormEvent) {
        e.preventDefault();
        setLoading(true);
        setError(null);

        try {
            const res = await fetch('/api/staff', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(newStaff)
            });

            const result = await res.json();

            if (res.ok) {
                setIsAdding(false);
                setNewStaff({ phone: "", fullName: "", role: "WAITER", password: "" });
                fetchEverything();
            } else {
                if (result.message?.includes("IconUser already registered")) {
                    setError("Ese teléfono ya está registrado.");
                } else if (result.message?.includes("Password should be")) {
                    setError("La contraseña debe tener al menos 6 caracteres.");
                } else {
                    setError(result.message || "Error al crear el usuario.");
                }
            }
        } catch {
            setError("Error de conexión con el servidor.");
        }
        setLoading(false);
    }

    async function guardarAcceso(e: React.FormEvent) {
        e.preventDefault();
        if (!editando) return;
        const cambios: Record<string, string> = {};
        if (editando.phone.trim() !== (editando.original ?? "")) cambios.phone = editando.phone;
        if (editando.password) cambios.password = editando.password;
        if (!Object.keys(cambios).length) { setEditando(null); return; }
        setGuardando(true);
        setError(null);
        const res = await fetch('/api/staff', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: editando.id, ...cambios }),
        }).catch(() => null);
        const out = await res?.json().catch(() => null);
        setGuardando(false);
        if (!res?.ok) { setError(out?.message || "No se pudo guardar."); return; }
        setEditando(null);
        fetchEverything();
    }

    async function confirmDelete() {
        if (!deleteId) return;
        setDeleteId(null);
        setLoading(true);
        try {
            const res = await fetch(`/api/staff?id=${deleteId}`, { method: 'DELETE' });
            const result = await res.json();
            if (res.ok) {
                fetchEverything();
            } else {
                setError(`Error: ${result.message}`);
                setLoading(false);
            }
        } catch {
            setError("Error de conexión");
            setLoading(false);
        }
    }

    return (
        <div className="pb-20">
            <div className="flex justify-between items-center mb-10">
                <div>
                    <h2 className="text-4xl font-semibold tracking-tight text-text-primary">Personal</h2>
                    <p className="text-text-secondary font-medium">Gestiona tu equipo y su desempeño</p>
                </div>
                <Button
                    onClick={() => setIsAdding(true)}
                    variant="primary" size="large" type="submit"
                >
                    <IconUserPlus size={18} />
                    <span>Registrar Nuevo</span>
                </Button>
            </div>

            {error && !isAdding && (
                <div className="bg-red-50 text-red-600 p-5 rounded-2xl mb-8 border border-red-100 text-sm font-semibold flex items-center gap-3">
                    <div className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                    {error}
                </div>
            )}

            {loading && profiles.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 gap-4">
                    <IconLoader2 className="animate-spin text-text-tertiary" size={48} />
                    <p className="text-text-secondary font-medium italic">Sincronizando equipo...</p>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                    {profiles.map((profile) => (
                        <motion.div
                            key={profile.id}
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="bg-white/70 backdrop-blur-2xl p-8 rounded-2xl border border-white/40 shadow-xl hover:shadow-dropdown transition-all group overflow-hidden relative"
                        >
                            <div className="relative z-10">
                                <div className="flex justify-between items-start mb-6">
                                    <div className="w-16 h-16 rounded-2xl bg-background-secondary-default flex items-center justify-center text-text-tertiary border border-border-table group-hover:scale-110 transition-transform">
                                        <IconUser size={32} />
                                    </div>
                                    <span className={`px-4 py-1.5 rounded-full text-xs font-semibold border ${profile.role === 'ADMIN'
                                        ? 'bg-accent-600 text-white border-accent-600'
                                        : 'bg-background-primary-default text-text-secondary border-border-table'
                                        }`}>
                                        {profile.role}
                                    </span>
                                </div>

                                <h4 className="text-2xl font-semibold text-text-primary tracking-tight leading-none mb-1">{profile.full_name || "Sin nombre"}</h4>
                                <div className="flex items-center gap-2 text-text-secondary mb-8 lowercase">
                                    <IconMail size={12} />
                                    <span className="text-xs font-semibold tracking-tight">{profile.phone || "Sin teléfono"}</span>
                                    <button onClick={() => { setError(null); setEditando({ id: profile.id, nombre: profile.full_name || "esta persona", phone: profile.phone ?? "", original: profile.phone ?? "", password: "" }); }} className="min-h-[44px] px-2 text-sm font-semibold text-accent-700 underline">
                                        Teléfono y contraseña
                                    </button>
                                </div>

                                <div className="grid grid-cols-2 gap-4 pt-6 border-t border-border-table/50">
                                    <div className="bg-background-secondary-default/50 p-4 rounded-2xl">
                                        <p className="text-xs font-semibold text-text-secondary mb-1">Mesas</p>
                                        <div className="flex items-center gap-2">
                                            <IconCoffee size={14} className="text-accent" />
                                            <span className="text-xl font-semibold text-text-primary">{profile.orders?.[0]?.count || 0}</span>
                                        </div>
                                    </div>
                                    <div className="flex flex-col gap-2">
                                        <button
                                            onClick={() => setDeleteId(profile.id)}
                                            className="flex-1 flex items-center justify-center gap-2 rounded-2xl bg-red-50 text-red-400 hover:bg-red-500 hover:text-white transition-all p-3"
                                        >
                                            <IconTrash size={16} />
                                        </button>
                                    </div>
                                </div>
                            </div>

                            <div className="absolute top-[-20%] right-[-10%] w-40 h-40 bg-background-secondary-default rounded-full blur-3xl opacity-50 group-hover:opacity-100 transition-opacity" />
                        </motion.div>
                    ))}
                </div>
            )}

            {/* TELÉFONO Y CONTRASEÑA DE UN EMPLEADO */}
            {editando && (
                <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center">
                    <form onSubmit={guardarAcceso} role="dialog" aria-modal="true" aria-label="Teléfono y contraseña" className="w-full max-w-md space-y-4 rounded-2xl bg-background-primary-default p-6 shadow-dropdown">
                        <h3 className="text-xl font-semibold text-text-primary">Acceso de {editando.nombre}</h3>
                        <label className="block">
                            <span className="mb-1 block text-sm font-semibold text-text-secondary">Teléfono (sin 0 ni 15). Con él entra en /acceso</span>
                            <InputBase type="tel" inputMode="tel" autoComplete="off" value={editando.phone} onChange={(e) => setEditando({ ...editando, phone: e.target.value })} placeholder="223 615 1152" size="large" fieldClassName="w-full" />
                        </label>
                        <label className="block">
                            <span className="mb-1 block text-sm font-semibold text-text-secondary">Contraseña nueva (dejala vacía para no cambiarla; mínimo 10)</span>
                            <PasswordInput autoComplete="new-password" minLength={10} value={editando.password} onChange={(e) => setEditando({ ...editando, password: e.target.value })} fieldClassName="w-full" />
                        </label>
                        {error && <p className="rounded-xl bg-red-50 p-3 text-base font-semibold text-red-700">{error}</p>}
                        <div className="grid grid-cols-2 gap-2">
                            <Button type="button" variant="secondary" size="large" onClick={() => setEditando(null)}>Cancelar</Button>
                            <Button type="submit" variant="primary" size="large" disabled={guardando}>{guardando ? "Guardando…" : "Guardar"}</Button>
                        </div>
                    </form>
                </div>
            )}

            {/* DELETE CONFIRMATION MODAL */}
            <AnimatePresence>
                {deleteId && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="absolute inset-0 bg-black/40 "
                            onClick={() => setDeleteId(null)}
                        />
                        <motion.div
                            initial={{ opacity: 0, scale: 0.9, y: 20 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.9, y: 20 }}
                            className="relative bg-background-primary-default p-8 rounded-2xl shadow-dropdown w-full max-w-sm text-center"
                        >
                            <div className="w-16 h-16 bg-red-100 text-red-500 rounded-full flex items-center justify-center mx-auto mb-4">
                                <IconTrash size={28} />
                            </div>
                            <h3 className="text-2xl font-semibold text-text-primary mb-2">¿Eliminar Empleado?</h3>
                            <p className="text-text-secondary font-medium text-sm mb-8">Esta acción no se puede deshacer.</p>

                            <div className="flex gap-3">
                                <Button
                                    onClick={() => setDeleteId(null)}
                                    variant="secondary" size="large" type="submit" className="flex-1"
                                >
                                    Cancelar
                                </Button>
                                <Button
                                    onClick={confirmDelete}
                                    variant="danger" size="large" type="submit" className="flex-1"
                                >
                                    Eliminar
                                </Button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* ADD STAFF MODAL */}
            <AnimatePresence>
                {isAdding && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="absolute inset-0 bg-black/20 "
                            onClick={() => setIsAdding(false)}
                        />
                        <motion.div
                            initial={{ opacity: 0, scale: 0.95, y: 20 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: 20 }}
                            className="relative bg-white/90 backdrop-blur-3xl p-10 rounded-2xl border border-white/40 shadow-dropdown w-full max-w-lg overflow-y-auto max-h-[90vh]"
                        >
                            <h3 className="text-4xl font-semibold text-text-primary mb-8 tracking-tight">Nuevo Empleado</h3>

                            {error && (
                                <div className="bg-red-50 text-red-600 p-5 rounded-2xl mb-8 border border-red-100 text-sm font-semibold flex items-center gap-3">
                                    <div className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                                    {error}
                                </div>
                            )}

                            <form onSubmit={handleAddStaff} className="space-y-6">
                                <div>
                                    <label className="block text-xs font-semibold text-text-secondary mb-3 ml-1">Nombre Completo</label>
                                    <InputBase
                                        type="text" required
                                        value={newStaff.fullName}
                                        onChange={e => setNewStaff({ ...newStaff, fullName: e.target.value })}
                                        size="large" fieldClassName="w-full"
                                        placeholder="Ej: Juan Pérez"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-text-secondary mb-3 ml-1">Contraseña (mín. 10 caracteres)</label>
                                    <PasswordInput
                                        required minLength={10} autoComplete="new-password"
                                        value={newStaff.password}
                                        onChange={e => setNewStaff({ ...newStaff, password: e.target.value })}
                                        size="large" fieldClassName="w-full"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-text-secondary mb-3 ml-1">Teléfono (para ingresar)</label>
                                    <PhoneInput
                                        value={newStaff.phone}
                                        onChange={v => setNewStaff({ ...newStaff, phone: v })}
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-text-secondary mb-3 ml-1">Rol</label>
                                    <NativeSelect
                                        value={newStaff.role}
                                        onChange={e => setNewStaff({ ...newStaff, role: e.target.value })}
                                        className="w-full"
                                    >
                                        <option value="WAITER">🤵 Mesero</option>
                                        <option value="KITCHEN">👨‍🍳 Cocina</option>
                                        <option value="MANAGER">🔑 Encargado</option>
                                        <option value="ADMIN">🛡️ Administrador</option>
                                    </NativeSelect>
                                </div>

                                <div className="flex gap-4 pt-6">
                                    <Button
                                        type="button"
                                        onClick={() => setIsAdding(false)}
                                        variant="secondary" size="large" className="flex-1"
                                    >
                                        Cancelar
                                    </Button>
                                    <Button
                                        type="submit"
                                        disabled={loading}
                                        variant="primary" size="large" className="flex-[2]"
                                    >
                                        {loading ? "Registrando..." : "Crear Perfil"}
                                    </Button>
                                </div>
                            </form>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
}
