"use client";

import { Button } from "@/components/base/buttons/button";
import { useEffect, useState, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { traerComandas, useKitchenTickets } from "@/lib/hooks/use-pos-data";
import { motion, AnimatePresence } from "framer-motion";
import { 
    IconClock, 
    IconCircleCheck, 
    IconChevronRight,
    IconChevronDown,
    IconToolsKitchen, 
    IconMessage, 
    IconLoader2,
    IconPrinter,
    IconVolume,
    IconVolumeOff
} from "@tabler/icons-react";
import { etiquetaComanda, mesaVisible, numeroPedido } from "@/lib/orders/etiqueta";
import { enVivo } from "@/lib/supabase/en-vivo";
import { soundAlerts } from "@/lib/audio/sound-alerts";
import { printKitchenTicket } from "@/lib/printer/kitchen-print";
import { toast } from "sonner";

type KitchenTicket = {
    id: string;
    table_id: number;
    items: { name: string; quantity: number; notes?: string }[];
    status: 'PENDING' | 'PREPARING' | 'READY' | 'DELIVERED';
    notes?: string;
    created_at: string;
    order_id?: string | null;
    orders?: { delivery_type: string | null; numero_dia?: number | null; customer_name?: string | null; order_type?: string | null; origen?: string | null; table_id?: number | null } | null;
    mesa?: { items?: unknown; order_type?: string | null } | null;
};

const cantidadProductos = (t: KitchenTicket) => t.items.reduce((s, i) => s + (Number(i.quantity) || 1), 0);

export default function KitchenPage() {
    const queryClient = useQueryClient();
    const { data: tickets = [], isLoading } = useKitchenTickets();
    const supabase = createClient();
    const [estTime, setEstTime] = useState<number>(15);
    // Comandas abiertas (desplegadas). Las que entran, cerradas.
    const [abiertos, setAbiertos] = useState<Set<string>>(() => new Set());
    const alternar = (id: string) => setAbiertos((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
    });

    // Auto-print & Sound preferences
    const [autoPrint, setAutoPrint] = useState<boolean>(false);
    const [soundEnabled, setSoundEnabled] = useState<boolean>(true);

    const autoPrintRef = useRef(autoPrint);
    const soundEnabledRef = useRef(soundEnabled);

    useEffect(() => {
        autoPrintRef.current = autoPrint;
    }, [autoPrint]);

    useEffect(() => {
        soundEnabledRef.current = soundEnabled;
    }, [soundEnabled]);

    useEffect(() => {
        const savedAutoPrint = localStorage.getItem("bloom_autoprint_kitchen");
        if (savedAutoPrint !== null) {
            setAutoPrint(savedAutoPrint === "true");
        }
        const savedSound = localStorage.getItem("bloom_sound_kitchen");
        if (savedSound !== null) {
            setSoundEnabled(savedSound === "true");
        }
    }, []);

    const toggleAutoPrint = () => {
        setAutoPrint(prev => {
            const next = !prev;
            localStorage.setItem("bloom_autoprint_kitchen", String(next));
            if (next) {
                toast.success("🖨️ Auto-impresión activada", {
                    description: "Las nuevas comandas se enviarán directo a la impresora térmica."
                });
            } else {
                toast.info("🖨️ Auto-impresión desactivada", {
                    description: "Podrás imprimir cada comanda manualmente."
                });
            }
            return next;
        });
    };

    const toggleSound = () => {
        setSoundEnabled(prev => {
            const next = !prev;
            localStorage.setItem("bloom_sound_kitchen", String(next));
            if (next) {
                soundAlerts.playKitchenChime();
                toast.success("🔔 Sonido de comandas activado");
            } else {
                toast.info("🔕 Sonido de comandas silenciado");
            }
            return next;
        });
    };

    const handleTestSound = () => {
        soundAlerts.playKitchenChime();
        toast.info("🔔 Sonando timbre de cocina");
    };

    // AI Prep Time Heuristic
    useEffect(() => {
        const activeTicketsCount = tickets.filter((t: KitchenTicket) => t.status !== 'DELIVERED').length;
        setEstTime(10 + Math.min(activeTicketsCount * 2, 40));
    }, [tickets]);

    useEffect(() => {
        // Comanda nueva: primero se trae completa, para avisar e imprimir con su mesa o su nombre.
        const avisarNueva = async (id: string) => {
            if (soundEnabledRef.current) soundAlerts.playKitchenChime();
            const lista = await traerComandas().catch(() => null) as KitchenTicket[] | null;
            if (lista) queryClient.setQueryData(['kitchen_tickets'], lista);
            const nueva = lista?.find((t) => t.id === id);
            toast.success(`¡Nueva comanda! ${nueva ? etiquetaComanda(nueva) : ''}`, {
                description: nueva ? `${nueva.items?.length || 0} ítems pedidos` : undefined,
                duration: 8000
            });
            if (autoPrintRef.current && nueva) printKitchenTicket(nueva);
        };

        return enVivo(supabase, () => supabase
            .channel('kitchen_realtime')
            .on('postgres_changes',
                { event: '*', schema: 'public', table: 'kitchen_tickets' },
                (payload) => {
                    if (payload.eventType === 'INSERT') {
                        void avisarNueva(payload.new.id);
                        return;
                    }
                    queryClient.setQueryData(['kitchen_tickets'], (oldTickets: KitchenTicket[] = []) => {
                        if (payload.eventType === 'UPDATE') {
                            const updated = payload.new as KitchenTicket;
                            if (!['PENDING', 'PREPARING', 'READY'].includes(updated.status)) {
                                return oldTickets.filter(t => t.id !== updated.id);
                            }
                            return oldTickets.map(t => t.id === updated.id ? { ...t, ...updated } : t);
                        } else if (payload.eventType === 'DELETE') {
                            return oldTickets.filter(t => t.id !== payload.old.id);
                        }
                        return oldTickets;
                    });
                }
            )
            .subscribe());
    }, [queryClient, supabase]);

    async function updateStatus(ticket: KitchenTicket) {
        const { id, status: currentStatus } = ticket;
        const statusMap: Record<string, string> = {
            // Sin "en preparación": de pendiente pasa directo a listo (PREPARING: comandas viejas).
            'PENDING': 'READY',
            'PREPARING': 'READY',
            'READY': 'DELIVERED'
        };

        const nextStatus = statusMap[currentStatus];
        if (!nextStatus) return;

        // Responde al toque: se ve el cambio enseguida y, si el servidor dice que no, la recarga lo deshace.
        queryClient.setQueryData(['kitchen_tickets'], (lista: KitchenTicket[] = []) =>
            nextStatus === 'DELIVERED'
                ? lista.filter((t) => t.id !== id)
                : lista.map((t) => (t.id === id ? { ...t, status: nextStatus as KitchenTicket['status'] } : t)));

        // Pedido web: se cambia el pedido (le avisa al cliente) y la base actualiza la comanda.
        if (ticket.order_id) {
            const delivery = ticket.orders?.delivery_type === 'delivery';
            const estado = nextStatus === 'READY' ? (delivery ? 'en_camino' : 'listo') : 'entregado';
            const res = await fetch('/api/orders/estado', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ orderId: ticket.order_id, estado }),
            }).catch(() => null);
            if (!res?.ok) {
                const out = await res?.json().catch(() => null);
                toast.error(out?.error ?? 'No se pudo cambiar el estado.');
            }
        } else {
            const { error } = await supabase.from('kitchen_tickets').update({ status: nextStatus }).eq('id', id);
            if (error) toast.error('No se pudo cambiar el estado.');
        }
        void queryClient.invalidateQueries({ queryKey: ['kitchen_tickets'] });
    }

    if (isLoading) return (
        <div className="min-h-screen flex flex-col items-center justify-center p-10 font-semibold text-text-secondary gap-4">
            <IconLoader2 className="animate-spin text-accent-200" size={48} />
            Cargando Cocina...
        </div>
    );

    return (
        <div className="p-4 sm:p-8 bg-background-secondary-default min-h-screen">
            <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 mb-8">
                <div>
                    <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight text-text-primary ">Panel de Cocina</h1>
                    <p className="text-text-secondary font-semibold text-xs mt-2 flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-green-500 animate-pulse" />
                        Comandas en Vivo • {tickets.length} órdenes activas
                    </p>
                </div>

                <div className="flex items-center gap-2">
                    <button
                        onClick={toggleAutoPrint}
                        aria-pressed={autoPrint}
                        className={`flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-2xl border px-3 text-xs font-semibold shadow-sm transition-all ${
                            autoPrint
                                ? 'bg-emerald-600 text-white border-emerald-700 shadow-emerald-500/20'
                                : 'bg-background-primary-default text-text-secondary border-border-table hover:bg-background-secondary-default'
                        }`}
                        title="Imprimir comanda automáticamente al entrar un nuevo pedido"
                        aria-label={`Auto-imprimir: ${autoPrint ? 'ON' : 'OFF'}`}
                    >
                        <IconPrinter size={18} />
                        <span className="hidden sm:inline">Auto-imprimir:</span> {autoPrint ? 'ON' : 'OFF'}
                    </button>

                    <button
                        onClick={toggleSound}
                        aria-pressed={soundEnabled}
                        className={`grid min-h-11 min-w-11 place-items-center rounded-2xl border transition-all ${
                            soundEnabled
                                ? 'bg-background-primary-default text-text-primary border-border-table hover:bg-background-secondary-default'
                                : 'bg-background-tertiary-default text-text-secondary border-border-table'
                        }`}
                        title={soundEnabled ? "Desactivar timbre sonoro" : "Activar timbre sonoro"}
                        aria-label={soundEnabled ? "Desactivar sonido" : "Activar sonido"}
                    >
                        {soundEnabled ? <IconVolume size={18} className="text-emerald-600" /> : <IconVolumeOff size={18} />}
                    </button>

                    <button
                        onClick={handleTestSound}
                        className="flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-2xl border border-border-table bg-white/80 px-3 text-xs font-semibold text-text-secondary transition-all hover:bg-background-primary-default"
                    >
                        🔔 Probar<span className="hidden sm:inline"> timbre</span>
                    </button>

                    <div className="flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-2xl border border-chocolate/5 bg-background-primary-default px-3 shadow-sm" aria-label={`Demora: ${estTime} minutos`}>
                        <IconClock size={16} className="text-text-secondary" />
                        <span className="hidden text-xs font-semibold text-text-secondary sm:inline">Demora:</span>
                        <span className="text-sm font-semibold text-text-primary">{estTime} min</span>
                    </div>
                </div>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                <AnimatePresence mode="popLayout">
                    {tickets.map((ticket: KitchenTicket) => (
                        <motion.div
                            key={ticket.id}
                            layout
                            initial={{ opacity: 0, scale: 0.9, y: 20 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.8, x: -50 }}
                            className={`bg-background-primary-default rounded-2xl p-6 sm:p-7 shadow-sm border-[3px] transition-all flex flex-col justify-between ${
                                ticket.status === 'READY' ? 'border-green-500 bg-green-50/20' :
                                ticket.status === 'PREPARING' ? 'border-bloom-500 bg-bloom-50/20' :
                                'border-transparent shadow-xl hover:shadow-chocolate/10'
                            }`}
                        >
                            <div>
                                <div className="flex flex-wrap justify-between items-start gap-3 mb-4">
                                    <div className="flex min-w-0 items-center gap-4">
                                        <div className="w-16 h-16 shrink-0 overflow-hidden bg-accent-700 text-white rounded-2xl flex items-center justify-center text-3xl font-semibold shadow-inner">
                                            {mesaVisible(ticket.table_id) ?? etiquetaComanda(ticket).charAt(0)}
                                        </div>
                                        <div className="min-w-0">
                                            <h3 className="break-words font-semibold text-2xl leading-tight text-text-primary">{etiquetaComanda(ticket)}</h3>
                                            <p className="text-sm font-semibold text-text-secondary flex items-center gap-1">
                                                {numeroPedido(ticket.orders ?? {})}
                                                <IconClock size={16} />
                                                {new Date(ticket.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                            </p>
                                        </div>
                                    </div>
                                    <span className={`shrink-0 px-3 py-2 rounded-xl text-sm font-semibold text-center min-w-[120px] leading-tight flex items-center justify-center ${
                                        ticket.status === 'READY' ? 'bg-green-500 text-white' :
                                        ticket.status === 'PREPARING' ? 'bg-amber-500 text-white' :
                                        'bg-accent-100 text-text-primary'
                                    }`}>
                                        {ticket.status === 'PENDING' ? (ticket.order_id ? 'Sin empezar' : 'Pendiente') :
                                         ticket.status === 'PREPARING' ? 'Pendiente' : ticket.orders?.delivery_type === 'delivery' ? 'En camino' : 'Listo'}
                                    </span>
                                </div>

                                {/* Desplegable: la comanda entra cerrada (resumen en una línea); tocar abre los productos. */}
                                <button
                                    type="button"
                                    onClick={() => alternar(ticket.id)}
                                    aria-expanded={abiertos.has(ticket.id)}
                                    data-desplegable-comanda
                                    className="mb-4 flex min-h-12 w-full items-center gap-3 rounded-2xl border border-border-table bg-background-secondary-default/70 px-4 py-2 text-left"
                                >
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-base font-semibold text-text-primary">
                                            {abiertos.has(ticket.id) ? 'Ocultar pedido' : `Ver pedido · ${cantidadProductos(ticket)} ${cantidadProductos(ticket) === 1 ? 'producto' : 'productos'}`}
                                        </span>
                                        {!abiertos.has(ticket.id) && (
                                            <span className="block truncate text-sm text-text-secondary">
                                                {ticket.items.map((i) => `${i.quantity}× ${i.name}`).join(' · ')}
                                                {(ticket.notes || ticket.items.some((i) => i.notes)) && ' · con nota'}
                                            </span>
                                        )}
                                    </span>
                                    <IconChevronDown size={22} className={`shrink-0 text-text-secondary transition-transform ${abiertos.has(ticket.id) ? 'rotate-180' : ''}`} />
                                </button>

                                {abiertos.has(ticket.id) && (<>
                                <div className="space-y-3 mb-6">
                                    {ticket.items.map((item, idx) => (
                                        <div key={idx} className="flex justify-between items-center bg-background-secondary-default/70 p-3.5 rounded-2xl border border-chocolate/5 gap-3">
                                            <div className="flex-1">
                                                <span className="font-semibold text-text-primary leading-tight text-xl block">{item.name}</span>
                                                {item.notes && (
                                                    <span className="text-base text-amber-800 italic font-semibold mt-1 block">↳ {item.notes}</span>
                                                )}
                                            </div>
                                            <span className="bg-accent-600 text-white w-11 h-11 rounded-full flex items-center justify-center text-xl font-semibold shrink-0">
                                                {item.quantity}
                                            </span>
                                        </div>
                                    ))}
                                </div>

                                {ticket.notes && (
                                    <div className="mb-6 p-3.5 bg-yellow-50 rounded-2xl border border-yellow-200 flex gap-2.5">
                                        <IconMessage size={16} className="text-yellow-600 shrink-0 mt-0.5" />
                                        <p className="text-base font-semibold text-yellow-900 leading-snug">{ticket.notes}</p>
                                    </div>
                                )}
                                </>)}
                            </div>

                            <div className="space-y-3 pt-2">
                                {/* Botón Imprimir Ticket (con la comanda abierta) */}
                                {abiertos.has(ticket.id) && (
                                <Button
                                    onClick={() => printKitchenTicket(ticket)}
                                    variant="secondary" size="large" type="button" className="w-full"
                                    title="Imprimir comanda en impresora térmica 80mm"
                                >
                                    <IconPrinter size={16} /> Imprimir Comanda
                                </Button>
                                )}

                                {/* Botón Estado */}
                                <button
                                    onClick={() => void updateStatus(ticket)}
                                    className={`w-full py-4 rounded-2xl font-semibold transition-all shadow-md flex items-center justify-center gap-2 px-4 text-center text-base ${
                                        ticket.status === 'READY' ? 'bg-green-600 text-white hover:bg-green-700' :
                                        ticket.status === 'PREPARING' ? 'bg-accent-600 text-white hover:opacity-90' :
                                        'bg-accent-700 text-white hover:opacity-90'
                                    }`}
                                >
                                    {(ticket.status === 'PENDING' || ticket.status === 'PREPARING') && (
                                        <> <IconCircleCheck size={18} /> {ticket.orders?.delivery_type === 'delivery' ? 'En camino' : 'Listo'} </>
                                    )}
                                    {ticket.status === 'READY' && (
                                        <> <IconChevronRight size={18} /> Entregado </>
                                    )}
                                </button>
                            </div>
                        </motion.div>
                    ))}
                </AnimatePresence>
            </div>

            {tickets.length === 0 && (
                <div className="flex flex-col items-center justify-center py-40 gap-6 opacity-30 text-text-secondary">
                    <IconToolsKitchen size={90} />
                    <p className="text-xl font-semibold ">Sin Comandas Pendientes</p>
                </div>
            )}
        </div>
    );
}
