/** ~400 días — alineado con el límite práctico de cookies y con @supabase/ssr defaults. */
export const SESSION_COOKIE_MAX_AGE = 400 * 24 * 60 * 60;

export const supabaseSessionCookieOptions = {
  path: "/",
  sameSite: "lax" as const,
  maxAge: SESSION_COOKIE_MAX_AGE,
  secure: process.env.NODE_ENV === "production",
};

/** Cookies de la sesión de Supabase ("sb-<proyecto>-auth-token" y sus partes .0, .1…). */
export const esCookieDeSesion = (nombre: string) => /^sb-[a-z0-9]+-auth-token(\.\d+)?$/.test(nombre);
