import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { getSupabaseAnonKey, getSupabaseUrl } from "@/lib/supabase/env";
import { supabaseSessionCookieOptions } from "@/lib/supabase/cookie-options";
import { normalizePhone } from "@/lib/phone";

export const dynamic = "force-dynamic";

const STAFF_ROLES = ["ADMIN", "MANAGER", "WAITER", "KITCHEN"];

// Limitador best-effort (en memoria): 6 intentos cada 10 minutos por IP + teléfono.
const attempts = new Map<string, { count: number; reset: number }>();
function limited(key: string) {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.reset < now) {
    attempts.set(key, { count: 1, reset: now + 10 * 60_000 });
    return false;
  }
  entry.count++;
  return entry.count > 6;
}

/** Ingreso del personal: teléfono o email + contraseña. Solo perfiles con is_customer=false y rol operativo. */
export async function POST(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const body = await request.json().catch(() => ({}));
  const usuario = String(body.usuario ?? "").trim().toLowerCase().slice(0, 200);
  const esEmail = usuario.includes("@");
  const phone = esEmail ? null : normalizePhone(usuario);
  const password = String(body.password ?? "");
  if (!esEmail && !phone) return NextResponse.json({ error: "Escribí tu teléfono o tu email." }, { status: 400 });
  if (!password) return NextResponse.json({ error: "Escribí tu contraseña." }, { status: 400 });
  if (limited(`${ip}:${phone ?? usuario}`)) {
    return NextResponse.json({ error: "Demasiados intentos. Esperá 10 minutos." }, { status: 429 });
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return NextResponse.json({ error: "El acceso no está configurado en el servidor." }, { status: 503 });
  }

  const service = createServiceRoleClient();
  let email = usuario;
  if (!esEmail) {
    const { data: matches } = await service.from("profiles").select("id, role, is_customer").eq("tel_norm", phone).limit(50);
    const staff = (matches ?? []).filter((p) => p.is_customer === false && STAFF_ROLES.includes(p.role ?? ""));
    if (staff.length === 0) return NextResponse.json({ error: "Ese teléfono no es del personal." }, { status: 401 });
    if (staff.length > 1) {
      return NextResponse.json({ error: "Ese teléfono está cargado en más de una persona del personal. Corregilo en Personal." }, { status: 409 });
    }
    const { data: found } = await service.auth.admin.getUserById(staff[0].id);
    if (!found?.user?.email) {
      return NextResponse.json({ error: "Esa cuenta del personal no tiene acceso configurado. Pedile ayuda al administrador." }, { status: 401 });
    }
    email = found.user.email;
  }

  const response = NextResponse.json({ status: "ok" });
  const supabase = createServerClient(getSupabaseUrl(), getSupabaseAnonKey(), {
    cookieOptions: supabaseSessionCookieOptions,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookies) => cookies.forEach(({ name, value, options }) => response.cookies.set(name, value, options)),
    },
  });
  const { data: signed, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !signed.user) {
    const codigo = (error as { code?: string } | null)?.code ?? "";
    const mensaje =
      codigo === "invalid_credentials" || /invalid login credentials/i.test(error?.message ?? "")
        ? "Contraseña incorrecta."
        : codigo === "email_not_confirmed"
          ? "La cuenta todavía no está confirmada. Pedile ayuda al administrador."
          : codigo === "user_banned"
            ? "Esa cuenta está bloqueada."
            : codigo === "over_request_rate_limit"
              ? "Demasiados intentos. Esperá unos minutos."
              : "No pudimos verificar la contraseña. Probá de nuevo.";
    if (!/Contraseña incorrecta/.test(mensaje)) console.error("[staff-login]", codigo, error?.message);
    return NextResponse.json({ error: mensaje }, { status: 401 });
  }

  // Con email no se sabe de antemano quién es: solo se entrega la sesión si es personal.
  const { data: perfil } = await service.from("profiles").select("role, is_customer").eq("id", signed.user.id).maybeSingle();
  if (perfil?.is_customer !== false || !STAFF_ROLES.includes(perfil.role ?? "")) {
    return NextResponse.json({ error: "Esa cuenta no es del personal." }, { status: 401 });
  }
  return response;
}
