"use client";

import { useState } from "react";
import Link from "next/link";
import { IconArrowLeft, IconCoffee } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/field";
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

  const conClave = needsPassword || personal;

  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-md flex-col px-4 pb-6 pt-2">
      <Button asChild variant="ghost" size="sm" className="-ml-3 self-start"><Link href="/menu"><IconArrowLeft size={24} /> Volver al menú</Link></Button>

      <div className="flex flex-1 flex-col justify-center gap-5 py-4">
        <div>
          <span className="mb-4 grid size-16 place-items-center rounded-card bg-brand text-gold"><IconCoffee size={38} stroke={1.6} /></span>
          <h1 className="text-4xl font-bold leading-tight text-brand">{personal ? "Personal de Bloom" : "Entrá a Bloom"}</h1>
          {!personal && <p className="mt-1 text-lg text-ink-soft">Solo necesitás tu teléfono.</p>}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {personal ? (
            <Field label="Teléfono o email">
              <Input autoFocus type="text" autoComplete="username" autoCapitalize="none" value={usuario} onChange={(e) => { setUsuario(e.target.value); setError(""); }} />
            </Field>
          ) : (
            <Field label="Tu teléfono" hint="Con característica, sin 0 ni 15">
              <Input
                autoFocus type="tel" inputMode="tel" autoComplete="tel" placeholder="223 615 1152" className="min-h-16 text-2xl"
                value={phone}
                onChange={(e) => { setPhone(e.target.value); setError(""); setNeedsRegistration(false); setNeedsPassword(false); setPassword(""); }}
              />
            </Field>
          )}

          {conClave && (
            <Field label="Contraseña">
              <Input autoFocus={needsPassword} type="password" autoComplete="current-password" value={password} onChange={(e) => { setPassword(e.target.value); setError(""); }} />
            </Field>
          )}

          {needsRegistration && (
            <Field label="Tu nombre" hint={`Es la primera vez que usás el ${formatPhone(phone)}.`}>
              <Input autoFocus autoComplete="name" value={fullName} onChange={(e) => { setFullName(e.target.value); setError(""); }} />
            </Field>
          )}

          {error && <Alert tone="bad">{error}</Alert>}

          <Button type="submit" block size="lg" loading={loading}>
            {needsRegistration ? "Crear mi cuenta" : conClave ? "Entrar" : "Continuar"}
          </Button>
        </form>
      </div>

      <Button
        variant="link"
        block
        onClick={() => { setPersonal((v) => !v); setError(""); setPassword(""); setNeedsPassword(false); setNeedsRegistration(false); }}
      >
        {personal ? "Soy cliente" : "Soy del personal"}
      </Button>
    </main>
  );
}
