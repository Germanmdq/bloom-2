"use client";

import { PasswordInput } from "@/components/base/input/password-input";
import { InputBase } from "@/components/base/input/input";
import { Button } from "@/components/base/buttons/button";
import { useEffect, useState } from "react";
import { IconArrowLeft, IconLoader2, IconPhone } from "@tabler/icons-react";
import { formatPhone, normalizePhone, PHONE_ERROR } from "@/lib/phone";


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

  // Si este dispositivo ya tiene la sesión abierta, no se vuelve a preguntar nada.
  useEffect(() => {
    let vivo = true;
    fetch("/api/auth/yo", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((yo) => {
        if (!vivo || !yo?.tipo) return;
        const destino = safeRedirect(new URLSearchParams(window.location.search).get("redirect"));
        if (yo.tipo === "personal") window.location.replace(destino.startsWith("/dashboard") ? destino : "/dashboard");
        else window.location.replace(destino.startsWith("/dashboard") ? "/cuenta" : destino);
      })
      .catch(() => {});
    return () => { vivo = false; };
  }, []);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");

    const cleanPhone = normalizePhone(phone);
    if (!cleanPhone) {
      setError(PHONE_ERROR);
      return;
    }
    if (needsRegistration && !fullName.trim()) {
      setError("Completá tu nombre para crear tu cuenta.");
      return;
    }

    setLoading(true);
    try {
      if (needsPassword) {
        const res = await fetch("/api/auth/staff-login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ usuario: cleanPhone, password }),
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

      const destino = safeRedirect(new URLSearchParams(window.location.search).get("redirect"));
      window.location.assign(destino.startsWith("/dashboard") ? "/cuenta" : destino);
    } catch {
      setError("No pudimos conectarnos. Revisá tu conexión e intentá de nuevo.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bloom-ui min-h-[100dvh] flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-[400px]">
        <button
          type="button"
          onClick={() => window.location.assign("/menu")}
          className="mb-4 inline-flex items-center gap-2 rounded-xl bg-white/80 px-3.5 py-2 text-xs font-semibold text-text-primary shadow-sm border border-border-table hover:bg-background-primary-default transition-all active:scale-95"
        >
          <IconArrowLeft size={16} strokeWidth={2.5} />
          <span>Volver al Menú</span>
        </button>

        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-accent-600 text-3xl shadow-xs">
            ☕
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-text-primary">Ingresar</h1>
          <p className="mt-1 text-sm font-medium text-text-secondary">Escribí tu característica y número, sin 0 ni 15</p>
        </div>

        <div className="glass-card p-8">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-[14px] font-semibold text-text-secondary mb-1.5">Número de teléfono</label>
              <div className="relative">
                <IconPhone className="pointer-events-none absolute z-10 left-4 top-1/2 -translate-y-1/2 text-text-secondary" size={20} />
                <InputBase
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="Ej. 223 615 1152"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={phone}
                  onChange={(event) => { setPhone(event.target.value); setError(""); setNeedsRegistration(false); setNeedsPassword(false); setPassword(""); }}
                  size="large" fieldClassName="w-full pl-12"
                  autoFocus
                />
              </div>
            </div>

            {needsPassword && (
              <div>
                <label className="block text-[14px] font-semibold text-text-secondary mb-1.5">Contraseña</label>
                <PasswordInput
                  autoComplete="current-password"
                  placeholder="Tu contraseña"
                  value={password}
                  onChange={(event) => { setPassword(event.target.value); setError(""); }}
                  size="large" fieldClassName="w-full"
                  autoFocus
                />
              </div>
            )}

            {needsRegistration && (
              <>
                <p className="text-xs font-medium text-text-secondary">
                  Es la primera vez que usás el {formatPhone(phone)}. Completá tus datos para crear tu cuenta.
                </p>
                <div>
                  <label className="block text-[14px] font-semibold text-text-secondary mb-1.5">Tu nombre</label>
                  <InputBase
                    type="text"
                    autoComplete="name"
                    placeholder="¿Cómo te llamás?"
                    value={fullName}
                    onChange={(event) => { setFullName(event.target.value); setError(""); }}
                    size="large" fieldClassName="w-full"
                    autoFocus
                  />
                </div>
              </>
            )}

            {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[14px] font-semibold text-red-700">{error}</p>}

            <Button
              type="submit"
              disabled={loading}
              variant="primary" size="large" className="w-full"
              
            >
              {loading ? <IconLoader2 className="h-5 w-5 animate-spin" /> : needsRegistration ? "CREAR CUENTA Y ENTRAR →" : needsPassword ? "ENTRAR →" : "CONTINUAR →"}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
