import { getMercadoPagoAccessToken } from "@/lib/mercadopago-access-token";

/** ¿Se puede cobrar online un pedido? Solo servidor. */
export const pagoOnlineDisponible = () =>
  process.env.PAYMENTS_SIMULATION === "true" || Boolean(getMercadoPagoAccessToken());
