import { createClient } from "@/lib/supabase/server";

export type Personal = { id: string; role: "ADMIN" | "MANAGER" | "WAITER" | "KITCHEN" };

/**
 * Personal con sesión, o null. La firma del token se verifica acá mismo (ES256, sin viaje a Auth) y el rol
 * se lee siempre de la base. Un cliente (is_customer) nunca es personal, aunque tenga un rol guardado.
 */
export async function requireDashboardAdmin(): Promise<Personal | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims?.sub;
  if (!id) return null;

  const { data: profile } = await supabase.from("profiles").select("role, is_customer").eq("id", id).maybeSingle();
  if (!profile || profile.is_customer !== false) return null;
  if (!["ADMIN", "MANAGER", "WAITER", "KITCHEN"].includes(profile.role ?? "")) return null;
  return { id, role: profile.role };
}

/** Solo administradores o encargados. */
export async function requireManager(): Promise<Personal | null> {
  const personal = await requireDashboardAdmin();
  return personal && ["ADMIN", "MANAGER"].includes(personal.role) ? personal : null;
}
