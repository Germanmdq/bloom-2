"use client";

import { Button } from "@/components/base/buttons/button";
import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { IconQrcode, IconRefresh } from "@tabler/icons-react";

type CaptureSession = { url: string; expiresAt: string };

export function InvoiceCaptureQr() {
  const [session, setSession] = useState<CaptureSession | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function createSession() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/invoice-capture/session", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "No se pudo crear el QR.");
      setSession(data);
      setOpen(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo crear el QR.");
      setOpen(true);
    } finally {
      setLoading(false);
    }
  }

  return <>
    <Button type="button" onClick={createSession} disabled={loading} variant="secondary" size="large">
      <IconQrcode size={18} /> {loading ? "Creando QR..." : "Cargar con QR"}
    </Button>
    {open && <div className="fixed inset-0 z-[100] grid place-items-center bg-black/40 p-5" onClick={() => setOpen(false)}>
      <div className="w-full max-w-sm rounded-2xl bg-background-primary-default p-7 text-center shadow-dropdown" onClick={event => event.stopPropagation()}>
        <h3 className="text-xl font-semibold">Escaneá para cargar facturas</h3>
        <p className="mt-2 text-sm text-text-secondary">Sirve para foto o PDF de compras, gastos, servicios y comprobantes.</p>
        {session ? <>
          <div className="mx-auto my-6 w-fit rounded-2xl bg-background-primary-default p-3 ring-1 ring-gray-100"><QRCodeSVG value={session.url} size={220} includeMargin /></div>
          <p className="text-xs font-semibold text-amber-700">Este QR vence a las {new Date(session.expiresAt).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}.</p>
          <button type="button" onClick={createSession} className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-text-secondary hover:text-text-primary"><IconRefresh size={15} /> Generar otro QR</button>
        </> : <p className="my-8 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">{error}</p>}
        <Button type="button" onClick={() => setOpen(false)} variant="secondary" size="large" className="mt-5 w-full">Cerrar</Button>
      </div>
    </div>}
  </>;
}
