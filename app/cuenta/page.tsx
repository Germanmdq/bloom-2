"use client";

import { DatosCliente, VistaCuenta } from "@/components/cuenta/VistaCuenta";
import type { CuentaCliente } from "@/lib/cuenta-cliente";
import { arsFormatter } from "@/lib/format";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { IconArrowLeft, IconLoader2, IconLogout } from "@tabler/icons-react";
import { usePedidoEnVivo } from "@/lib/orders/usePedidoEnVivo";
import { createClient } from "@/lib/supabase/client";

const GREEN = "#1a3028";

type CuentaData = CuentaCliente & {
  paymentsEnabled: boolean;
};

const money = (n: number) => arsFormatter.format(n);
export default function CuentaPage() {
  const [data, setData] = useState<CuentaData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ fullName: "", phone: "", address: "" });
  const [editando, setEditando] = useState(false);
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
      if (res.status === 403) {
        window.location.replace("/dashboard"); // es personal: su lugar es el panel
        return;
      }
      if (!res.ok) {
        setError(json.error ?? "No pudimos cargar tu cuenta.");
        return;
      }
      setData(json as CuentaData);
      setError("");
    } catch {
      setError("No pudimos conectarnos. Revisá tu conexión.");
    } finally {
      setLoading(false);
    }
  }, []);

  const { pedido } = usePedidoEnVivo({ alCambiar: load });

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

  if (loading) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-[#f7f5ef]">
        <IconLoader2 className="h-8 w-8 animate-spin text-[#1a3028]" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center gap-4 bg-[#f7f5ef] px-6 text-center">
        <p className="font-semibold text-neutral-700">{error || "No pudimos cargar tu cuenta."}</p>
        <Link href="/acceso" className="rounded-xl px-5 py-3 text-sm font-bold text-white" style={{ backgroundColor: GREEN }}>Ingresar</Link>
      </div>
    );
  }

  const inputClass = "w-full min-h-[48px] rounded-2xl border-2 border-neutral-200 bg-white px-4 text-[16px] font-semibold outline-none focus:border-[#1a3028]";

  return (
    <div className="bloom-ui min-h-[100dvh] pb-16">
      <header className="sticky top-0 z-10 border-b border-[#c4b896]/30 bg-[#fffdf8]/90 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center justify-between">
          <Link href="/menu" className="inline-flex items-center gap-2 text-sm font-bold" style={{ color: GREEN }}>
            <IconArrowLeft size={18} /> Volver al menú
          </Link>
          <button type="button" onClick={logout} className="inline-flex items-center gap-1.5 text-sm font-bold text-neutral-500">
            <IconLogout size={18} /> Salir
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-3 px-4 pt-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight" style={{ color: GREEN }}>Mi cuenta</h1>
          <p className="text-sm font-medium text-neutral-500">Hola, {data.profile.fullName || "bienvenido/a"}</p>
        </div>

        {payMessage && (
          <p className={`rounded-2xl px-4 py-3 text-sm font-semibold ${payMessage.ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{payMessage.text}</p>
        )}

        <VistaCuenta
          cuenta={data}
          activo={pedido ?? data.activo}
          pago={data.paymentsEnabled ? (
            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                {(["total", "parcial"] as const).map((m) => (
                  <button key={m} type="button" aria-pressed={payMode === m} onClick={() => setPayMode(m)} className={`btn ${payMode === m ? "btn-primary" : "btn-glass"}`}>
                    {m === "total" ? "Pagar todo" : "Otro importe"}
                  </button>
                ))}
              </div>
              {payMode === "parcial" && (
                <input className={inputClass} inputMode="decimal" placeholder="Importe" aria-label="Importe" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
              )}
              <button type="button" onClick={pay} disabled={paying} className="btn btn-primary w-full">
                {paying ? <IconLoader2 className="h-5 w-5 animate-spin" /> : "Pagar"}
              </button>
            </div>
          ) : (
            <p className="mt-1 text-base font-medium text-[#5f5c46]">Se puede pagar en el local. Pago online: próximamente.</p>
          )}
          datos={editando ? (
          <form onSubmit={save} className="space-y-3">
            <label className="block">
              <span className="mb-1 block text-sm font-bold text-neutral-700">Nombre</span>
              <input className={inputClass} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} autoComplete="name" />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-bold text-neutral-700">Teléfono</span>
              <input className={inputClass} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} inputMode="tel" autoComplete="tel" placeholder="223 615 1152" />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-bold text-neutral-700">Dirección</span>
              <input className={inputClass} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} autoComplete="street-address" placeholder="Ej. Tribunales, piso 4" />
            </label>
            {message && (
              <p className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${message.ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{message.text}</p>
            )}
            <button type="submit" disabled={saving} className="flex min-h-[48px] w-full items-center justify-center rounded-2xl text-sm font-black text-white disabled:opacity-60" style={{ backgroundColor: GREEN }}>
              {saving ? <IconLoader2 className="h-5 w-5 animate-spin" /> : "GUARDAR CAMBIOS"}
            </button>
          </form>
          ) : (
            <>
              <DatosCliente profile={data.profile} />
              <button
                type="button"
                onClick={() => {
                  setForm({ fullName: data.profile.fullName, phone: data.profile.phone, address: data.profile.address });
                  setEditando(true);
                }}
                className="btn btn-glass mt-2 w-full"
              >
                Editar
              </button>
            </>
          )}
        />

      </main>
    </div>
  );
}
