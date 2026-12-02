"use client";

import { Button } from "@/components/base/buttons/button";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { IconCalendar, IconClock, IconUsers, IconPhone, IconCircleCheck, IconCircleX, IconRefresh } from "@tabler/icons-react";

type Reservation = {
    id: string;
    customer_name: string;
    customer_phone: string;
    date: string;
    time: string;
    guests: number;
    notes: string;
    status: "PENDING" | "CONFIRMED" | "CANCELLED";
    created_at: string;
};

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
    PENDING:   { label: "Pendiente",  color: "bg-yellow-100 text-yellow-700" },
    CONFIRMED: { label: "Confirmada", color: "bg-green-100 text-green-700" },
    CANCELLED: { label: "Cancelada",  color: "bg-red-100 text-red-500" },
};

export default function ReservationsPage() {
    const queryClient = useQueryClient();
    const [filter, setFilter] = useState<"ALL" | "PENDING" | "CONFIRMED" | "CANCELLED">("ALL");
    const { data: reservations = [], isLoading: loading, error, refetch } = useQuery({
        queryKey: ["reservas"],
        staleTime: 30_000,
        queryFn: async () => {
            const ayer = new Date(Date.now() - 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
            const { data, error } = await createClient()
                .from("reservations")
                .select("id, customer_name, customer_phone, date, time, guests, notes, status, created_at")
                .gte("date", ayer)
                .order("date")
                .order("time")
                .limit(300);
            if (error) throw error;
            return data as Reservation[];
        },
    });
    const load = () => void refetch();

    const updateStatus = async (id: string, status: Reservation["status"]) => {
        const antes = queryClient.getQueryData<Reservation[]>(["reservas"]);
        queryClient.setQueryData<Reservation[]>(["reservas"], (rs) => rs?.map((r) => (r.id === id ? { ...r, status } : r)));
        const { data, error } = await createClient().from("reservations").update({ status }).eq("id", id).select("id");
        if (error || !data?.length) {
            queryClient.setQueryData(["reservas"], antes);
            toast.error("No se pudo cambiar la reserva.");
        }
        void queryClient.invalidateQueries({ queryKey: ["reservas-pendientes"] });
    };

    const filtered = filter === "ALL" ? reservations : reservations.filter(r => r.status === filter);
    const pending = reservations.filter(r => r.status === "PENDING").length;

    return (
        <div className="min-h-full pb-24">
            <div className="flex items-center justify-between mb-6">
                <div>
                    <h2 className="text-3xl font-semibold tracking-tight text-text-primary">Reservas</h2>
                    {pending > 0 && (
                        <p className="text-sm text-yellow-600 font-semibold mt-0.5">{pending} pendiente{pending > 1 ? "s" : ""} de confirmar</p>
                    )}
                </div>
                <Button onClick={load} variant="secondary" size="large" type="submit">
                    <IconRefresh size={18} className="text-text-secondary" />
                </Button>
            </div>

            {/* Filtros */}
            <div className="flex gap-2 mb-6 flex-wrap">
                {(["ALL", "PENDING", "CONFIRMED", "CANCELLED"] as const).map(s => (
                    <button
                        key={s}
                        onClick={() => setFilter(s)}
                        className={`px-4 py-1.5 rounded-full text-sm font-semibold transition-colors ${filter === s ? "bg-accent-600 text-white" : "bg-background-secondary-default text-text-secondary hover:bg-background-tertiary-default"}`}
                    >
                        {s === "ALL" ? "Todas" : STATUS_LABELS[s].label}
                    </button>
                ))}
            </div>

            {error && <p className="mb-4 rounded-2xl bg-red-50 p-4 text-base font-semibold text-red-700">No se pudieron cargar las reservas.</p>}
            {loading ? (
                <div className="text-text-secondary text-sm">Cargando...</div>
            ) : filtered.length === 0 ? (
                <div className="text-center py-20 text-text-secondary">
                    <IconCalendar size={40} className="mx-auto mb-3 opacity-30" />
                    <p className="font-semibold">No hay reservas</p>
                </div>
            ) : (
                <div className="space-y-3">
                    {filtered.map(r => {
                        const st = STATUS_LABELS[r.status];
                        return (
                            <div key={r.id} className="bg-background-primary-default rounded-2xl p-5 shadow-sm border border-border-table space-y-3">
                                <div className="flex items-start justify-between gap-3">
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <p className="font-semibold text-text-primary text-base">{r.customer_name}</p>
                                            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${st.color}`}>{st.label}</span>
                                        </div>
                                        <a href={`tel:${r.customer_phone}`} className="text-sm text-bloom-600 font-semibold flex items-center gap-1 mt-0.5">
                                            <IconPhone size={13} /> {r.customer_phone}
                                        </a>
                                    </div>
                                    <div className="text-right text-sm text-text-secondary shrink-0">
                                        <p className="font-semibold text-text-primary text-base flex items-center gap-1 justify-end">
                                            <IconCalendar size={15} className="text-bloom-500" />
                                            {new Date(r.date + "T12:00:00").toLocaleDateString("es-AR", { weekday: "short", day: "numeric", month: "short" })}
                                        </p>
                                        <p className="flex items-center gap-1 justify-end mt-0.5">
                                            <IconClock size={13} /> {r.time} · <IconUsers size={13} /> {r.guests} {r.guests === 1 ? "persona" : "personas"}
                                        </p>
                                    </div>
                                </div>

                                {r.notes && (
                                    <p className="text-xs text-text-secondary bg-background-secondary-default px-3 py-2 rounded-xl italic">
                                        {`\u201C${r.notes}\u201D`}
                                    </p>
                                )}

                                {r.status === "PENDING" && (
                                    <div className="flex gap-2 pt-1">
                                        <button
                                            onClick={() => updateStatus(r.id, "CONFIRMED")}
                                            className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-green-500 hover:bg-green-600 text-white text-sm font-semibold transition-colors"
                                        >
                                            <IconCircleCheck size={16} /> Confirmar
                                        </button>
                                        <Button
                                            onClick={() => updateStatus(r.id, "CANCELLED")}
                                            variant="secondary" size="large" type="submit" className="flex-1"
                                        >
                                            <IconCircleX size={16} /> Cancelar
                                        </Button>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
