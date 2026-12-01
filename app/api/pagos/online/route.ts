import { NextResponse } from "next/server";
import { pagoOnlineDisponible } from "@/lib/payments/disponible";

export const dynamic = "force-dynamic";

/** La carta lo consulta para ofrecer o no el pago online. */
export function GET() {
  return NextResponse.json({ disponible: pagoOnlineDisponible() });
}
