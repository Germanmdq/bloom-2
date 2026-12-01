"use client";

import { useState } from "react";
import { IconArrowLeft, IconLoader2, IconPhone } from "@tabler/icons-react";
import { formatPhone, normalizePhone, PHONE_ERROR } from "@/lib/phone";

const GREEN = "#2d4a3e";
const CREAM = "#F5EDD8";

type AccessResult =
  | { status: "needs_registration" }
  | { status: "needs_password" }
  | { status: "ok"; name: string; created: boolean }
  | { error: string };

/** Solo rutas internas, para no redirigir a sitios externos. */
function safeRedirect(raw: string | null, fallback = "/cuenta") {
  return raw && raw.startsWith("/") && !raw.startsWith("//") ? raw : fallback;
}
export default function AccesoPage() {
  const [phone, setPhone] = useState("");
  const [fullName, setFullName] = useState("");
  const [needsRegistration, setNeedsRegistration] = useState(false);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [personal, setPersonal] = useState(false);
  const [usuario, setUsuario] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");

    const cleanPhone = normalizePhone(phone);
    if (!personal && !cleanPhone) {
      setError(PHONE_ERROR);
      return;
    }
    if (needsRegistration && !fullName.trim()) {
      setError("Completá tu nombre para crear tu cuenta.");
      return;
    }

    setLoading(true);
    try {
      if (needsPassword || personal) {
        const res = await fetch("/api/auth/staff-login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ usuario: personal ? usuario : cleanPhone, password }),
        });
        const out = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          setError(out.error ?? "No pudimos ingresar. Intentá de nuevo.");
          return;
        }
        const target = safeRedirect(new URLSearchParams(window.location.search).get("redirect"), "/dashboard");
        window.location.assign(target.startsWith("/dashboard") ? target : "/dashboard");
        return;
      }
      const response = await fetch("/api/auth/phone-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: cleanPhone,
          fullName: needsRegistration ? fullName.trim() : undefined,
        }),
      });
      const result = await response.json() as AccessResult;

      if (!response.ok || "error" in result) {
        setError("error" in result ? result.error : "No pudimos ingresar. Intentá de nuevo.");
        return;
      }
      if (result.status === "needs_password") {
        setNeedsPassword(true);
        return;
      }
      if (result.status === "needs_registration") {
        setNeedsRegistration(true);
        return;
      }

      window.location.assign(safeRedirect(new URLSearchParams(window.location.search).get("redirect")));
    } catch {
      setError("No pudimos conectarnos. Revisá tu conexión e intentá de nuevo.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bloom-ui min-h-[100dvh] flex flex-col items-center justify-center px-4 py-12" style={{ backgroundColor: CREAM }}>
      <div className="w-full max-w-[400px]">
        <button
          type="button"
          onClick={() => window.location.assign("/menu")}
          className="mb-4 inline-flex items-center gap-2 rounded-xl bg-white/80 px-3.5 py-2 text-xs font-bold text-[#1a3028] shadow-sm border border-neutral-200 hover:bg-white transition-all active:scale-95"
        >
          <IconArrowLeft size={16} strokeWidth={2.5} />
          <span>Volver al Menú</span>
        </button>

        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl text-3xl shadow-md" style={{ backgroundColor: GREEN }}>
            ☕
          </div>
          <h1 className="text-2xl font-black tracking-tight text-neutral-900">Ingresar</h1>
          <p className="mt-1 text-lg font-semibold text-neutral-700">{personal ? "Personal de Bloom" : "Escribí tu teléfono, sin 0 ni 15"}</p>
        </div>

        <div className="glass-card p-8">
          <form onSubmit={handleSubmit} className="space-y-4">
            {personal ? (
            <div>
              <label htmlFor="usuario" className="block text-lg font-bold text-neutral-700 mb-1.5">Teléfono o email</label>
              <input
                id="usuario"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                value={usuario}
                onChange={(event) => { setUsuario(event.target.value); setError(""); }}
                className="w-full min-h-[56px] rounded-2xl border-2 border-neutral-200 bg-white px-4 text-lg font-semibold outline-none focus:border-[#2d4a3e]"
                autoFocus
              />
            </div>
            ) : (
            <div>
              <label className="block text-[14px] font-bold text-neutral-700 mb-1.5">Número de teléfono</label>
              <div className="relative">
                <IconPhone className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" size={20} />
                <input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="Ej. 223 615 1152"
                  value={phone}
                  onChange={(event) => { setPhone(event.target.value); setError(""); setNeedsRegistration(false); setNeedsPassword(false); setPassword(""); }}
                  className="w-full min-h-[52px] rounded-2xl border-2 border-neutral-200 bg-white px-4 pl-12 text-[16px] font-semibold outline-none placeholder:text-neutral-300 placeholder:font-normal focus:border-[#c9a84c] focus:ring-2 focus:ring-[#c9a84c]/25 transition-all"
                  autoFocus
                />
              </div>
            </div>
            )}

            {(needsPassword || personal) && (
              <div>
                <label className="block text-[14px] font-bold text-neutral-700 mb-1.5">Contraseña</label>
                <input
                  type="password"
                  autoComplete="current-password"
                  placeholder="Tu contraseña"
                  value={password}
                  onChange={(event) => { setPassword(event.target.value); setError(""); }}
                  className="w-full min-h-[52px] rounded-2xl border-2 border-neutral-200 bg-white px-4 text-[16px] font-semibold outline-none placeholder:text-neutral-300 focus:border-[#2d4a3e]"
                  autoFocus
                />
              </div>
            )}

            {needsRegistration && (
              <>
                <p className="text-xs font-medium text-neutral-500">
                  Es la primera vez que usás el {formatPhone(phone)}. Completá tus datos para crear tu cuenta.
                </p>
                <div>
                  <label className="block text-[14px] font-bold text-neutral-700 mb-1.5">Tu nombre</label>
                  <input
                    type="text"
                    autoComplete="name"
                    placeholder="¿Cómo te llamás?"
                    value={fullName}
                    onChange={(event) => { setFullName(event.target.value); setError(""); }}
                    className="w-full min-h-[52px] rounded-2xl border-2 border-neutral-200 bg-white px-4 text-[16px] font-semibold outline-none placeholder:text-neutral-300 focus:border-[#2d4a3e]"
                    autoFocus
                  />
                </div>
              </>
            )}

            {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[14px] font-semibold text-red-700">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="flex min-h-[54px] w-full items-center justify-center rounded-2xl text-[16px] font-black text-white shadow-md transition hover:opacity-90 disabled:opacity-60"
              style={{ backgroundColor: GREEN }}
            >
              {loading ? <IconLoader2 className="h-5 w-5 animate-spin" /> : needsRegistration ? "CREAR CUENTA Y ENTRAR →" : needsPassword || personal ? "ENTRAR →" : "CONTINUAR →"}
            </button>
          </form>
        </div>

        <button
          type="button"
          onClick={() => { setPersonal((v) => !v); setError(""); setPassword(""); setNeedsPassword(false); setNeedsRegistration(false); }}
          className="mt-4 min-h-[48px] w-full text-base font-bold text-[#2d4a3e] underline"
        >
          {personal ? "Soy cliente" : "Soy del personal"}
        </button>
      </div>
    </div>
  );
}
