"use client";

import { normalizePhone, normalizePhoneOrKeep, PHONE_ERROR } from "@/lib/phone";
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { IconCircleCheck } from "@tabler/icons-react";
import Link from "next/link";
import { PublicPage } from "@/components/PublicPage";
import { Button } from "@/components/ui/button";
import { Choice } from "@/components/ui/choice";
import { Alert, EmptyState } from "@/components/ui/feedback";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { createClient } from "@/lib/supabase/client";

const HORARIOS = [
    "08:00", "08:30", "09:00", "09:30",
    "10:00", "10:30", "11:00", "11:30",
    "12:00", "12:30", "13:00", "13:30",
    "14:00", "14:30", "15:00", "15:30",
    "16:00", "16:30", "17:00", "17:30",
    "18:00", "18:30", "19:00", "19:30",
    "20:00", "20:30",
];

const PERSONAS = [1, 2, 3, 4, 5, 6, 7, 8];

function getTodayStr() {
    return new Date().toISOString().split("T")[0];
}

export default function ReservationsPage() {
    const supabase = createClient();

    const [form, setForm] = useState({
        name: "",
        phone: "",
        date: "",
        time: "",
        guests: 2,
        notes: "",
    });
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [loading, setLoading] = useState(false);
    const [sent, setSent] = useState(false);
    const [sendError, setSendError] = useState(false);

    const set = (key: string, val: any) => {
        setForm(f => ({ ...f, [key]: val }));
        setErrors(e => ({ ...e, [key]: "" }));
    };

    const validate = () => {
        const e: Record<string, string> = {};
        if (!form.name.trim()) e.name = "Ingresá tu nombre";
        if (!form.phone.trim() || !normalizePhone(form.phone)) e.phone = PHONE_ERROR;
        if (!form.date) e.date = "Elegí una fecha";
        if (!form.time) e.time = "Elegí un horario";
        setErrors(e);
        return Object.keys(e).length === 0;
    };

    const handleSubmit = async () => {
        if (!validate()) return;
        setLoading(true);
        setSendError(false);
        const { error } = await supabase.from("reservations").insert({
            customer_name: form.name,
            customer_phone: normalizePhoneOrKeep(form.phone),
            date: form.date,
            time: form.time,
            guests: form.guests,
            notes: form.notes,
            status: "PENDING",
        });
        setLoading(false);
        if (error) {
            console.error(error);
            setSendError(true);
            return;
        }
        setSent(true);
    };

    return (
        <PublicPage>
            <div className="mx-auto max-w-lg px-4 pt-6">
                <AnimatePresence mode="wait" initial={false}>
                    {sent ? (
                        <motion.div key="lista" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
                            <EmptyState
                                icon={<IconCircleCheck size={34} />}
                                title="¡Recibimos tu reserva!"
                                description={`${form.date.split("-").reverse().join("/")} a las ${form.time}, ${form.guests} ${form.guests === 1 ? "persona" : "personas"}. Te la confirmamos por teléfono.`}
                            >
                                <Button asChild block><Link href="/menu">Ver el menú</Link></Button>
                            </EmptyState>
                        </motion.div>
                    ) : (
                        <motion.form
                            key="formulario"
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.15 }}
                            noValidate
                            onSubmit={(e) => { e.preventDefault(); void handleSubmit(); }}
                            className="space-y-4"
                        >
                            <h1 className="text-3xl font-bold text-brand">Reservá tu mesa</h1>
                            <Field label="Nombre" error={errors.name}>
                                <Input autoComplete="name" aria-invalid={Boolean(errors.name)} value={form.name} onChange={(e) => set("name", e.target.value)} />
                            </Field>
                            <Field label="Teléfono" error={errors.phone}>
                                <Input type="tel" inputMode="tel" autoComplete="tel" placeholder="223 615 1152" aria-invalid={Boolean(errors.phone)} value={form.phone} onChange={(e) => set("phone", e.target.value)} />
                            </Field>
                            <div className="grid grid-cols-2 gap-3">
                                <Field label="Fecha" error={errors.date}>
                                    <Input type="date" className="px-3" min={getTodayStr()} aria-invalid={Boolean(errors.date)} value={form.date} onChange={(e) => set("date", e.target.value)} />
                                </Field>
                                <Field label="Horario" error={errors.time}>
                                    <Select aria-invalid={Boolean(errors.time)} value={form.time} onChange={(e) => set("time", e.target.value)}>
                                        <option value="">Elegir</option>
                                        {HORARIOS.map((h) => <option key={h} value={h}>{h}</option>)}
                                    </Select>
                                </Field>
                            </div>
                            <div>
                                <p className="mb-1.5 text-base font-bold">Personas</p>
                                <Choice
                                    label="Cantidad de personas"
                                    columns={4}
                                    value={String(form.guests)}
                                    onChange={(n) => set("guests", Number(n))}
                                    options={PERSONAS.map((n) => ({ id: String(n), label: n }))}
                                />
                            </div>
                            <Field label="Aclaraciones (opcional)">
                                <Textarea rows={2} placeholder="Alergias, cumpleaños…" value={form.notes} onChange={(e) => set("notes", e.target.value)} />
                            </Field>
                            {sendError && <Alert tone="bad">No pudimos guardar tu reserva. Comunicate con el local para reservar.</Alert>}
                            <Button type="submit" block size="lg" loading={loading}>Reservar</Button>
                        </motion.form>
                    )}
                </AnimatePresence>
            </div>
        </PublicPage>
    );
}
