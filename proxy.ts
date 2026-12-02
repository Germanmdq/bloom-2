import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseAnonKey, getSupabaseUrl } from "@/lib/supabase/env";
import { esCookieDeSesion, supabaseSessionCookieOptions } from "@/lib/supabase/cookie-options";

export async function proxy(request: NextRequest) {
  // API de Bloom OS: se autentica con token propio; no necesita sesión de Supabase.
  if (request.nextUrl.pathname.startsWith("/api/os/")) return NextResponse.next();

  let response = NextResponse.next({ request });

  const supabase = createServerClient(getSupabaseUrl(), getSupabaseAnonKey(), {
    cookieOptions: supabaseSessionCookieOptions,
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  // Verifica la firma del token (ES256) sin ir al servidor de Auth, y renueva la sesión si venció.
  // El rol lo controlan app/dashboard/layout.tsx, cada API y las reglas RLS de la base.
  const { data } = await supabase.auth.getClaims();
  const { pathname } = request.nextUrl;

  // Safari (también la app instalada en iPhone) le pone 7 días a las cookies que escribe la página. En cada visita
  // (al abrir una pantalla, o cuando la app abierta desde la pantalla de inicio consulta la cuenta o el último pedido)
  // el servidor vuelve a escribir la sesión con 400 días: dura más de 6 meses desde la última visita y solo
  // termina con "Cerrar sesión". El refresh token de Supabase no vence (sin límite de tiempo ni de inactividad).
  const visita = request.headers.get("sec-fetch-dest") === "document" || /^\/api\/(cuenta|ultimo-pedido|mi-pedido)$/.test(pathname);
  if (data?.claims && visita) {
    const yaEscritas = new Set(response.cookies.getAll().map((c) => c.name));
    for (const c of request.cookies.getAll()) {
      if (esCookieDeSesion(c.name) && !yaEscritas.has(c.name)) {
        response.cookies.set(c.name, c.value, { ...supabaseSessionCookieOptions });
      }
    }
  }

  if (!data?.claims) {
    if (pathname === "/") return NextResponse.redirect(new URL("/acceso?redirect=/", request.url));
    if (pathname.startsWith("/cuenta")) return NextResponse.redirect(new URL("/acceso?redirect=/cuenta", request.url));
    if (pathname.startsWith("/dashboard")) return NextResponse.redirect(new URL("/acceso?redirect=/dashboard", request.url));
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sw.js|manifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|mp4|json|webmanifest|html)$).*)",
  ],
};
