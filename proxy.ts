import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseAnonKey, getSupabaseUrl } from "@/lib/supabase/env";
import { supabaseSessionCookieOptions } from "@/lib/supabase/cookie-options";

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

  if (!data?.claims) {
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
