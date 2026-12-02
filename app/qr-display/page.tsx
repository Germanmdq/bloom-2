"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import QRCode from "react-qr-code";

function QRDisplay() {
  const params = useSearchParams();
  const url = params.get("url");
  const amount = params.get("amount");

  if (!url) {
    return (
      <div className="flex h-screen items-center justify-center bg-background-primary-default">
        <p className="text-text-secondary font-semibold">Sin QR</p>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col items-center justify-center bg-background-primary-default gap-8 px-8">
      <div className="flex flex-col items-center gap-2">
        <img src="/logo.png" alt="Bloom" className="h-12 object-contain" onError={(e) => (e.currentTarget.style.display = "none")} />
        <p className="text-2xl font-semibold text-text-primary tracking-tight">Bloom Café</p>
      </div>

      {amount && (
        <p className="text-5xl font-semibold text-text-primary tabular-nums">{amount}</p>
      )}

      <div className="rounded-2xl bg-background-primary-default p-6 shadow-dropdown border border-border-table">
        <QRCode value={url} size={260} />
      </div>

      <div className="flex flex-col items-center gap-1 text-center">
        <p className="text-base font-semibold text-text-secondary">Escaneá con Mercado Pago</p>
        <p className="text-sm font-medium text-text-secondary">Abrí la app → Escaner → Apuntá acá</p>
      </div>
    </div>
  );
}

export default function QRDisplayPage() {
  return (
    <Suspense>
      <QRDisplay />
    </Suspense>
  );
}
