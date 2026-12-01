"use client";

import { Button } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/field";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

const MIN_LENGTH = 12;

export default function CambiarPasswordPage() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (next.length < MIN_LENGTH) return setMsg({ ok: false, text: `La contraseña nueva debe tener al menos ${MIN_LENGTH} caracteres.` });
    if (next !== repeat) return setMsg({ ok: false, text: "Las contraseñas nuevas no coinciden." });
    if (next === current) return setMsg({ ok: false, text: "La contraseña nueva tiene que ser distinta de la actual." });

    setBusy(true);
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user?.email) return setMsg({ ok: false, text: "No hay una sesión de administrador activa. Volvé a ingresar." });

      // Se confirma la contraseña actual antes de cambiarla (protege una sesión abierta y desatendida).
      const check = await supabase.auth.signInWithPassword({ email: user.email, password: current });
      if (check.error) return setMsg({ ok: false, text: "La contraseña actual no es correcta." });

      const { error } = await supabase.auth.updateUser({ password: next });
      if (error) return setMsg({ ok: false, text: error.message || "No se pudo cambiar la contraseña." });

      setCurrent("");
      setNext("");
      setRepeat("");
      setMsg({ ok: true, text: "Contraseña actualizada. Usá la nueva la próxima vez que ingreses." });
    } catch {
      setMsg({ ok: false, text: "No pudimos conectarnos. Probá de nuevo." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md">
      <PageHeader title="Mi contraseña" description={`Al menos ${MIN_LENGTH} caracteres.`} />
      <Card>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Contraseña actual"><Input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required /></Field>
          <Field label="Contraseña nueva"><Input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} minLength={MIN_LENGTH} required /></Field>
          <Field label="Repetí la contraseña nueva"><Input type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} minLength={MIN_LENGTH} required /></Field>
          {msg && <Alert tone={msg.ok ? "ok" : "bad"}>{msg.text}</Alert>}
          <Button type="submit" block loading={busy}>Cambiar contraseña</Button>
        </form>
      </Card>
    </div>
  );
}
