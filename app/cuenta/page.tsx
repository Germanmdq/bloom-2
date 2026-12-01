"use client";

import { arsFormatter } from "@/lib/format";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { IconArrowLeft, IconLogout, IconShoppingBag } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Card, CardTitle, List } from "@/components/ui/card";
import { Choice } from "@/components/ui/choice";
import { Alert, EmptyState, Loading } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/field";
import { EstadoCobroChip, EstadoPedidoChip } from "@/components/ui/status";
import { PedidoActivoBanner } from "@/components/PedidoActivoBanner";
import { createClient } from "@/lib/supabase/client";

type PaymentStatus = "pagado" | "pendiente" | "parcial" | "cancelado";
type CuentaData = {
  profile: { fullName: string; phone: string; phoneFormatted: string; address: string };
  balance: number;
  paymentsEnabled: boolean;
  orders: Array<{
    id: string;
    createdAt: string;
    total: number;
    paymentStatus: PaymentStatus;
    paidAmount: number;
    onAccount: boolean;
    channel: string;
    items: Array<{ name: string; quantity: number }>;
  }>;
  movements: Array<{ id: string; date: string; type: "cargo" | "pago"; amount: number; detail: string }>;
};

const money = (n: number) => arsFormatter.format(n);
const when = (iso: string) => new Date(iso).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });

const PAGO: Record<PaymentStatus, React.ReactNode> = {
  pagado: <EstadoCobroChip estado="pagado" />,
  pendiente: <EstadoCobroChip estado="impago" />,
  parcial: <EstadoCobroChip estado="parcial" />,
  cancelado: <EstadoPedidoChip estado="cancelado" />,
};

export default function CuentaPage() {
  const [data, setData] = useState<CuentaData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ fullName: "", phone: "", address: "" });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [payMode, setPayMode] = useState<"total" | "parcial">("total");
  const [payAmount, setPayAmount] = useState("");
  const [paying, setPaying] = useState(false);
  const [payMessage, setPayMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/cuenta", { cache: "no-store" });
      if (res.status === 401) {
        window.location.replace("/acceso?redirect=/cuenta");
        return;
      }
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "No pudimos cargar tu cuenta.");
        return;
      }
      setData(json as CuentaData);
      setForm({ fullName: json.profile.fullName, phone: json.profile.phone, address: json.profile.address });
    } catch {
      setError("No pudimos conectarnos. Revisá tu conexión.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    // Al volver de Mercado Pago: el webhook acredita en segundos; se refresca el saldo unas veces.
    const result = new URLSearchParams(window.location.search).get("pago");
    if (!result) return;
    window.history.replaceState(null, "", "/cuenta");
    if (result === "ok") setPayMessage({ ok: true, text: "¡Gracias! Estamos acreditando tu pago; el saldo se actualiza en unos segundos." });
    else if (result === "pendiente") setPayMessage({ ok: true, text: "Tu pago está pendiente de acreditación. Cuando se confirme se descuenta de tu saldo." });
    else setPayMessage({ ok: false, text: "No se completó el pago. Podés intentarlo de nuevo." });
    const timers = [4000, 10000, 20000].map((ms) => setTimeout(() => void load(), ms));
    return () => timers.forEach(clearTimeout);
  }, [load]);

  async function pay() {
    if (!data) return;
    const amount = Number(payAmount.replace(",", "."));
    if (payMode === "parcial" && (!Number.isFinite(amount) || amount < 1 || amount > data.balance)) {
      setPayMessage({ ok: false, text: `Ingresá un monto entre $1 y ${money(data.balance)}.` });
      return;
    }
    setPaying(true);
    setPayMessage(null);
    try {
      const res = await fetch("/api/cuenta/pagar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payMode === "total" ? { mode: "total" } : { mode: "parcial", amount }),
      });
      const json = await res.json();
      if (!res.ok) {
        setPayMessage({ ok: false, text: json.error ?? "No pudimos iniciar el pago." });
        return;
      }
      window.location.assign(json.redirect_url);
    } catch {
      setPayMessage({ ok: false, text: "No pudimos conectarnos." });
    } finally {
      setPaying(false);
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch("/api/cuenta", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) setMessage({ ok: false, text: json.error ?? "No pudimos guardar." });
      else {
        setMessage({ ok: true, text: "Datos guardados." });
        // Guardado: directo a la carta para pedir
        window.location.assign("/menu");
        return;
      }
    } catch {
      setMessage({ ok: false, text: "No pudimos conectarnos." });
    } finally {
      setSaving(false);
    }
  }

  async function logout() {
    await createClient().auth.signOut();
    window.location.assign("/acceso");
  }

  if (loading) return <Loading full label="Abriendo tu cuenta…" />;

  if (error || !data) {
    return (
      <main className="mx-auto flex min-h-[100dvh] max-w-lg flex-col justify-center gap-4 p-4">
        <Alert tone="bad">{error || "No pudimos cargar tu cuenta."}</Alert>
        <Button asChild block><Link href="/acceso">Ingresar</Link></Button>
      </main>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-page pb-10">
      <header className="sticky top-0 z-10 border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-2xl items-center justify-between px-2">
          <Button asChild variant="ghost" size="sm"><Link href="/menu"><IconArrowLeft size={24} /> Menú</Link></Button>
          <Button variant="ghost" size="sm" onClick={logout}><IconLogout size={22} /> Salir</Button>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-4 px-4 pt-4">
        <h1 className="break-words text-3xl font-bold text-brand">Hola{data.profile.fullName ? `, ${data.profile.fullName}` : ""}</h1>
        <div className="-mx-4 empty:hidden"><PedidoActivoBanner /></div>

        <Card>
          <p className="text-lg font-semibold text-ink-soft">Cuenta corriente</p>
          <p className={`font-display text-4xl font-bold tabular-nums ${data.balance > 0 ? "text-bad" : "text-ok"}`}>
            {data.balance > 0 ? money(data.balance) : data.balance < 0 ? `${money(-data.balance)} a favor` : "Estás al día"}
          </p>
          {data.balance > 0 && (
            <div className="mt-1 space-y-3">
              <p className="text-lg text-ink-soft">Es lo que te falta pagar.</p>
              {data.paymentsEnabled ? (
                <>
                  <Choice
                    label="Cuánto querés pagar"
                    value={payMode}
                    onChange={setPayMode}
                    options={[{ id: "total", label: "Pagar todo" }, { id: "parcial", label: "Otro importe" }]}
                  />
                  {payMode === "parcial" && (
                    <Field label="Importe">
                      <Input inputMode="decimal" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
                    </Field>
                  )}
                  <Button block size="lg" onClick={pay} loading={paying}>Pagar</Button>
                </>
              ) : (
                <Alert>Podés pagarlo en el local. El pago online estará disponible próximamente.</Alert>
              )}
            </div>
          )}
        </Card>

        {payMessage && <Alert tone={payMessage.ok ? "ok" : "bad"}>{payMessage.text}</Alert>}

        <section>
          <h2 className="mb-2 text-xl font-bold">Mis pedidos</h2>
          {data.orders.length === 0 ? (
            <EmptyState icon={<IconShoppingBag size={30} />} title="Todavía no hiciste pedidos">
              <Button asChild block><Link href="/menu">Ver el menú</Link></Button>
            </EmptyState>
          ) : (
            <List>
              {data.orders.map((o) => (
                <li key={o.id} className="space-y-2 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xl font-bold tabular-nums">{money(o.total)}</span>
                    {PAGO[o.paymentStatus]}
                  </div>
                  {o.items.length > 0 && <p className="break-words text-lg">{o.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}</p>}
                  {o.paymentStatus === "parcial" && <p className="text-lg font-bold text-warn">Faltan {money(o.total - o.paidAmount)}</p>}
                  <p className="text-base text-ink-soft">{when(o.createdAt)}{o.onAccount ? ", a cuenta" : ""}</p>
                </li>
              ))}
            </List>
          )}
        </section>

        {data.movements.length > 0 && (
          <details className="rounded-card border border-line bg-surface px-5 py-2">
            <summary className="min-h-12 cursor-pointer text-xl font-bold leading-[3rem]">Movimientos de mi cuenta</summary>
            <ul className="divide-y divide-line">
              {data.movements.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-3 py-3 text-lg">
                  <span className="min-w-0">
                    <span className="block font-semibold">{m.detail}</span>
                    <span className="block text-base text-ink-soft">{when(m.date)}</span>
                  </span>
                  <span className={`shrink-0 font-bold tabular-nums ${m.type === "pago" ? "text-ok" : "text-ink"}`}>
                    {m.type === "pago" ? "−" : "+"} {money(m.amount)}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}

        <Card>
          <CardTitle>Mis datos</CardTitle>
          <form onSubmit={save} className="mt-3 space-y-4">
            <Field label="Nombre"><Input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} autoComplete="name" /></Field>
            <Field label="Teléfono"><Input type="tel" inputMode="tel" autoComplete="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <Field label="Dirección"><Input autoComplete="street-address" placeholder="Ej. Tribunales, piso 4" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
            {message && <Alert tone={message.ok ? "ok" : "bad"}>{message.text}</Alert>}
            <Button type="submit" block loading={saving}>Guardar cambios</Button>
          </form>
        </Card>
      </main>
    </div>
  );
}
