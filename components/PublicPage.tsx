import Link from "next/link";
import { IconCoffee, IconMapPin } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";

const MAPA = "https://maps.google.com/?q=Almirante+Brown+2005+Mar+del+Plata";

/** Encabezado y pie de las páginas públicas (reservas, nosotros). */
export function PublicPage({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-[100dvh] flex-col bg-page text-ink">
      <header className="sticky top-0 z-40 border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4">
          <Link href="/" className="flex min-h-12 items-center gap-3">
            <span className="grid size-11 place-items-center rounded-control bg-brand text-gold"><IconCoffee size={26} /></span>
            <span className="font-display text-2xl font-bold text-brand">Bloom</span>
          </Link>
          <Button asChild size="sm"><Link href="/menu">Ver el menú</Link></Button>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="mt-10 border-t border-line bg-surface">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-1 px-4 py-5 text-base font-semibold">
          <a href={MAPA} target="_blank" rel="noopener noreferrer" className="flex min-h-12 items-center gap-2 underline underline-offset-4">
            <IconMapPin size={22} /> Almirante Brown 2005, Mar del Plata
          </a>
          <Link href="/about" className="flex min-h-12 items-center underline underline-offset-4">Nosotros</Link>
          <Link href="/reservations" className="flex min-h-12 items-center underline underline-offset-4">Reservas</Link>
          <Link href="/cuenta" className="flex min-h-12 items-center underline underline-offset-4">Mi cuenta</Link>
        </div>
      </footer>
    </div>
  );
}
