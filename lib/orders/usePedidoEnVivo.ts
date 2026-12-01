"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { soundAlerts } from "@/lib/audio/sound-alerts";
import { esActivo, mensajeCliente } from "@/lib/orders/estados";
import { olvidarPedido, PEDIDO_ENVIADO, pedidoRecordado, recordarPedido } from "@/lib/orders/mi-pedido";
import type { PedidoCliente } from "@/lib/orders/para-cliente";
import { createClient } from "@/lib/supabase/client";
import { enVivo } from "@/lib/supabase/en-vivo";

const clave = (id: string) => `bloom_estado_${id}`;

// Último estado anunciado EN ESTA pantalla. No alcanza con localStorage: lo comparten todas las pestañas,
// y una que está de fondo se "comía" el aviso de la que el cliente está mirando.
const sonado = new Map<string, string | null>();
const mostrado = new Map<string, string | null>();

/**
 * Avisa cada cambio. El sonido va siempre; el cartel, recién con la pantalla a la vista, y ahí queda como visto
 * (localStorage): si cambió con la app cerrada o de fondo, se muestra al volver.
 */
function avisarCambio(p: PedidoCliente) {
  if (!mostrado.has(p.id)) {
    let visto: string | null = null;
    try { visto = localStorage.getItem(clave(p.id)); } catch {}
    // Si no se hizo en este teléfono y nunca se vio acá, no hay cambio que avisar.
    if (visto === null && pedidoRecordado() !== p.id) visto = p.estado;
    sonado.set(p.id, visto);
    mostrado.set(p.id, visto);
  }
  if (sonado.get(p.id) !== p.estado) {
    sonado.set(p.id, p.estado);
    try { soundAlerts.playOrderAlert(); } catch {}
    try { navigator.vibrate?.([200, 100, 200]); } catch {}
  }
  if (document.visibilityState !== "visible") return;
  if (mostrado.get(p.id) !== p.estado) {
    mostrado.set(p.id, p.estado);
    toast(mensajeCliente(p.estado, p.delivery), { id: `pedido-${p.id}`, duration: 8000 });
  }
  try { localStorage.setItem(clave(p.id), p.estado); } catch {}
}

/**
 * Pedido del cliente en vivo. Realtime + control cada 10 s + al volver a la app: así funciona también con la
 * PWA instalada, que corta las conexiones en segundo plano. `fijo`: seguir ese pedido (pantalla "Mi pedido").
 */
export function usePedidoEnVivo({ fijo, alCambiar }: { fijo?: string | null; alCambiar?: () => void } = {}) {
  const [pedido, setPedido] = useState<PedidoCliente | null>(null);
  const [cargando, setCargando] = useState(true);
  const [sinConexion, setSinConexion] = useState(false);
  const idRef = useRef<string | null>(null);
  const firmaRef = useRef("");
  const turnoRef = useRef(0);
  const alCambiarRef = useRef(alCambiar);
  useEffect(() => { alCambiarRef.current = alCambiar; });

  const cargar = useCallback(async () => {
    const pedir = async (id?: string | null) => {
      const res = await fetch(id ? `/api/mi-pedido?id=${id}` : "/api/mi-pedido", { cache: "no-store" });
      if (!res.ok) throw new Error();
      return (await res.json()).pedido as PedidoCliente | null;
    };
    if (fijo === "") return; // todavía no se sabe cuál seguir
    const turno = ++turnoRef.current;
    const viejo = () => turno !== turnoRef.current; // llegó otra consulta después: esta respuesta ya no vale
    try {
      const id = fijo ?? pedidoRecordado() ?? idRef.current;
      let p = id ? await pedir(id) : null;
      if (viejo()) return;
      if (p) avisarCambio(p);
      // Terminó: se suelta recién cuando el final se mostró. De fondo se conserva, para mostrarlo al volver.
      const aLaVista = document.visibilityState === "visible";
      if (aLaVista && p && !esActivo(p.estado) && pedidoRecordado() === p.id) olvidarPedido();
      if (!fijo && (!p || (!esActivo(p.estado) && aLaVista))) {
        p = await pedir(); // otro pedido activo de la cuenta
        if (viejo()) return;
        if (p) {
          avisarCambio(p);
          recordarPedido(p.id); // así, si termina con la app cerrada, al abrirla se avisa
        }
      }
      idRef.current = p?.id ?? null;
      setSinConexion(false);
      const firma = JSON.stringify(p);
      if (firma !== firmaRef.current) {
        const primera = firmaRef.current === "";
        firmaRef.current = firma;
        setPedido(p);
        if (!primera) alCambiarRef.current?.();
      }
    } catch {
      if (!viejo()) setSinConexion(true);
    } finally {
      if (!viejo()) setCargando(false);
    }
  }, [fijo]);

  useEffect(() => {
    void cargar();
    const alVolver = () => document.visibilityState === "visible" && void cargar();
    const t = setInterval(alVolver, 10_000);
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("online", alVolver);
    window.addEventListener("pageshow", alVolver);
    window.addEventListener(PEDIDO_ENVIADO, alVolver);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("online", alVolver);
      window.removeEventListener("pageshow", alVolver);
      window.removeEventListener(PEDIDO_ENVIADO, alVolver);
    };
  }, [cargar]);

  // Un solo canal con todos los pedidos de la cuenta: también aparece el que se acaba de mandar.
  useEffect(() => {
    const supabase = createClient();
    return enVivo(supabase, (usuario) => supabase
      .channel(`pedidos-cliente-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `customer_id=eq.${usuario}` }, () => void cargar())
      .subscribe((estado) => { if (estado === "SUBSCRIBED") void cargar(); }));
  }, [cargar]);

  return { pedido, cargando, sinConexion, recargar: cargar };
}
