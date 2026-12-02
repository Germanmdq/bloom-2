"use client";

import { useEffect, useState } from "react";
import { IconBell, IconBellOff } from "@tabler/icons-react";
import { Button } from "@/components/base/buttons/button";
import { suscribirPushStaff } from "@/lib/push/client";

const PREGUNTADO = "bloom_avisos_staff_preguntado";
type Estado = "cargando" | "no-soportado" | "preguntar" | "activo" | "bloqueado" | "descartado";

/**
 * Permiso de notificaciones del personal: se pide una sola vez, con un cartel que explica para qué.
 * Si lo rechaza, queda un aviso chico con cómo activarlo. Con permiso, este navegador se suscribe a los avisos push.
 */
export function AvisosDelSistema() {
  const [estado, setEstado] = useState<Estado>("cargando");

  useEffect(() => {
    if (!("Notification" in window)) return setEstado("no-soportado");
    const p = Notification.permission;
    if (p === "granted") {
      setEstado("activo");
      void suscribirPushStaff().catch(() => {});
    } else if (p === "denied") setEstado("bloqueado");
    else {
      let ya = false;
      try { ya = localStorage.getItem(PREGUNTADO) === "1"; } catch {}
      setEstado(ya ? "descartado" : "preguntar");
    }
  }, []);

  async function activar() {
    try { localStorage.setItem(PREGUNTADO, "1"); } catch {}
    const r = await Notification.requestPermission();
    if (r === "granted") {
      setEstado("activo");
      void suscribirPushStaff().catch(() => {});
    } else setEstado(r === "denied" ? "bloqueado" : "descartado");
  }

  if (estado === "preguntar") {
    return (
      <section role="dialog" aria-label="Activar avisos" className="mb-5 flex flex-col gap-3 rounded-2xl border border-accent-200 bg-accent-50 p-4 sm:flex-row sm:items-center">
        <IconBell size={28} className="shrink-0 text-accent-700" />
        <p className="flex-1 text-base font-semibold text-text-primary">
          Activá los avisos para enterarte de los pedidos aunque estés en otra pantalla.
        </p>
        <div className="flex gap-2">
          <Button type="button" variant="primary" size="large" onClick={() => void activar()}>Activar avisos</Button>
          <Button type="button" variant="secondary" size="large" onClick={() => { try { localStorage.setItem(PREGUNTADO, "1"); } catch {} setEstado("descartado"); }}>Ahora no</Button>
        </div>
      </section>
    );
  }
  if (estado === "bloqueado" || estado === "descartado") {
    return (
      <p data-avisos-apagados className="mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">
        <IconBellOff size={16} className="shrink-0" />
        Los avisos del sistema están apagados: si estás en otra pantalla no te vas a enterar de los pedidos nuevos.
        {estado === "descartado" ? (
          <button type="button" onClick={() => void activar()} className="min-h-9 font-semibold underline">Activarlos</button>
        ) : (
          <span>Para activarlos: tocá el candado al lado de la dirección → Notificaciones → Permitir, y recargá la página.</span>
        )}
      </p>
    );
  }
  return null;
}
