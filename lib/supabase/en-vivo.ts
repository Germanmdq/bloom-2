"use client";

import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

/**
 * Abre un canal en vivo con la sesión ya puesta. Si el canal se abre antes, entra como anónimo,
 * las reglas RLS lo filtran y los cambios no llegan nunca, sin ningún error.
 * `abrir` recibe el id del usuario y devuelve el canal ya suscripto. Devuelve la función para cerrarlo.
 */
export function enVivo(supabase: SupabaseClient, abrir: (usuario: string) => RealtimeChannel): () => void {
  let canal: RealtimeChannel | null = null;
  let vivo = true;
  void (async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!vivo || !session) return;
    await supabase.realtime.setAuth(session.access_token);
    if (vivo) canal = abrir(session.user.id);
  })().catch((e) => console.warn("[en vivo]", e));
  return () => {
    vivo = false;
    if (canal) void supabase.removeChannel(canal);
  };
}
