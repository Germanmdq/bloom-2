"use client";

import { useEffect, useState, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { useKitchenTickets } from "@/lib/hooks/use-pos-data";
import { motion, AnimatePresence } from "framer-motion";
import { IconPrinter, IconToolsKitchen, IconVolume, IconVolumeOff } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/card";
import { EmptyState, Loading } from "@/components/ui/feedback";
import { Badge, EstadoPedidoChip } from "@/components/ui/status";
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
    orders?: { delivery_type: string | null } | null;
};

export default function KitchenPage() {
    const queryClient = useQueryClient();
    const { data: tickets = [], isLoading } = useKitchenTickets();
    const supabase = createClient();
    const [estTime, setEstTime] = useState<number>(15);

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
        // Subscribe to real-time changes with Optimistic Updates & Alerts
        const channel = supabase
            .channel('kitchen_realtime')
            .on('postgres_changes',
                { event: '*', schema: 'public', table: 'kitchen_tickets' },
                (payload) => {
                    queryClient.setQueryData(['kitchen_tickets'], (oldTickets: KitchenTicket[] = []) => {
                        if (payload.eventType === 'INSERT') {
                            const newTicket = payload.new as KitchenTicket;

                            // 1. Sonido campana de cocina
                            if (soundEnabledRef.current) {
                                soundAlerts.playKitchenChime();
                            }

                            // 2. Toast aviso cocina
                            toast.success(`¡Nueva Comanda! Mesa ${newTicket.table_id || 'Mostrador'}`, {
                                description: `${newTicket.items?.length || 0} ítems pedidos`,
                                duration: 8000
                            });

                            // 3. Auto-impresión térmica directa si está habilitada
                            if (autoPrintRef.current) {
                                printKitchenTicket(newTicket);
                            }

                            // Trae también si es delivery (no viene en el aviso en vivo)
                            void queryClient.invalidateQueries({ queryKey: ['kitchen_tickets'] });
                            return oldTickets.some(t => t.id === newTicket.id) ? oldTickets : [...oldTickets, newTicket];
                        } else if (payload.eventType === 'UPDATE') {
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
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, [queryClient, supabase]);

    async function updateStatus(ticket: KitchenTicket) {
        const { id, status: currentStatus } = ticket;
        const statusMap: Record<string, string> = {
            'PENDING': 'PREPARING',
            'PREPARING': 'READY',
            'READY': 'DELIVERED'
        };

        const nextStatus = statusMap[currentStatus];
        if (!nextStatus) return;

        // Pedido web: se cambia el pedido (le avisa al cliente) y la base actualiza la comanda.
        if (ticket.order_id) {
            const delivery = ticket.orders?.delivery_type === 'delivery';
            const estado = nextStatus === 'PREPARING' ? 'en_preparacion' : nextStatus === 'READY' ? (delivery ? 'en_camino' : 'listo') : 'entregado';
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

    if (isLoading) return <Loading label="Cargando la cocina…" />;

    return (
        <div>
            <PageHeader title="Cocina" description={`${tickets.length} ${tickets.length === 1 ? "comanda" : "comandas"}, demora estimada ${estTime} min`}>
                <Button size="sm" variant={soundEnabled ? "soft" : "outline"} aria-pressed={soundEnabled} onClick={toggleSound}>
                    {soundEnabled ? <IconVolume size={22} /> : <IconVolumeOff size={22} />} {soundEnabled ? "Con sonido" : "Sin sonido"}
                </Button>
                <Button size="sm" variant="soft" onClick={handleTestSound}>Probar sonido</Button>
                <Button size="sm" variant={autoPrint ? "primary" : "soft"} aria-pressed={autoPrint} onClick={toggleAutoPrint}>
                    <IconPrinter size={22} /> Imprimir solo: {autoPrint ? "sí" : "no"}
                </Button>
            </PageHeader>

            {tickets.length === 0 && (
                <EmptyState icon={<IconToolsKitchen size={32} />} title="No hay comandas pendientes" description="Las nuevas aparecen acá solas." />
            )}

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                <AnimatePresence mode="popLayout" initial={false}>
                    {tickets.map((ticket: KitchenTicket) => {
                        const delivery = ticket.orders?.delivery_type === 'delivery';
                        const estado = ticket.status === 'PREPARING' ? 'en_preparacion' : ticket.status === 'READY' ? (delivery ? 'en_camino' : 'listo') : null;
                        return (
                            <motion.article
                                key={ticket.id}
                                layout="position"
                                initial={{ opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.18 }}
                                className="flex flex-col gap-4 rounded-card border-2 border-line bg-surface p-4"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div>
                                        <h2 className="text-3xl font-bold leading-tight">{ticket.table_id ? `Mesa ${ticket.table_id}` : delivery ? "Delivery" : "Retiro"}</h2>
                                        <p className="text-lg tabular-nums text-ink-soft">
                                            {new Date(ticket.created_at).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}
                                        </p>
                                    </div>
                                    {estado ? <EstadoPedidoChip estado={estado} /> : <Badge tone="warn">Sin empezar</Badge>}
                                </div>

                                <ul className="flex-1 divide-y divide-line">
                                    {ticket.items.map((item, idx) => (
                                        <li key={idx} className="flex gap-4 py-2.5 text-2xl font-bold leading-tight">
                                            <span className="min-w-9 shrink-0 tabular-nums text-gold-ink">{item.quantity}</span>
                                            <span className="min-w-0 break-words">
                                                {item.name}
                                                {item.notes && <span className="mt-1 block text-lg text-gold-ink">{item.notes}</span>}
                                            </span>
                                        </li>
                                    ))}
                                </ul>

                                {ticket.notes && <p className="rounded-control bg-gold-soft px-4 py-3 text-lg font-semibold">{ticket.notes}</p>}

                                <div className="space-y-2">
                                    <Button block size="lg" variant={ticket.status === 'PREPARING' ? "ok" : "primary"} onClick={() => void updateStatus(ticket)}>
                                        {ticket.status === 'PENDING' ? "En preparación" : ticket.status === 'PREPARING' ? (delivery ? "En camino" : "Listo") : "Entregado"}
                                    </Button>
                                    <Button block size="sm" variant="soft" onClick={() => printKitchenTicket(ticket)}><IconPrinter size={22} /> Imprimir</Button>
                                </div>
                            </motion.article>
                        );
                    })}
                </AnimatePresence>
            </div>
        </div>
    );
}
