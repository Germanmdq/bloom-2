"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePedidosWeb } from "./PedidosWeb";
import { IconLayoutGrid, IconShoppingBag, IconToolsKitchen, IconDots, IconUsers } from "@tabler/icons-react";

const mainLinks = [
    { href: "/dashboard/pedidos",      label: "Pedidos",  icon: IconShoppingBag },
    { href: "/dashboard/tables",       label: "Mesas",    icon: IconLayoutGrid },
    { href: "/dashboard/clientes",     label: "Clientes", icon: IconUsers },
    { href: "/dashboard/kitchen",      label: "Cocina",   icon: IconToolsKitchen },
];

interface MobileBottomNavProps {
    onMoreClick: () => void;
}

export function MobileBottomNav({ onMoreClick }: MobileBottomNavProps) {
    const pathname = usePathname();
    const { sinTomar } = usePedidosWeb();

    const item = "flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-sm font-bold";
    return (
        <nav aria-label="Secciones" className="pwa-safe-bottom fixed inset-x-0 bottom-0 z-50 border-t border-line bg-surface md:hidden">
            <div className="flex h-[4.5rem] items-stretch">
                {mainLinks.map(({ href, label, icon: Icon }) => {
                    const isActive = pathname.startsWith(href);
                    return (
                        <Link key={href} href={href} aria-current={isActive ? "page" : undefined} className={`${item} ${isActive ? "text-brand" : "text-ink-soft"}`}>
                            <span className={`relative grid h-8 w-12 place-items-center rounded-full ${isActive ? "bg-gold-soft" : ""}`}>
                                <Icon size={25} />
                                {href === "/dashboard/pedidos" && sinTomar.length > 0 && (
                                    <span className="absolute -right-1 -top-1 grid h-6 min-w-6 place-items-center rounded-full bg-bad px-1 text-sm text-white">{sinTomar.length}</span>
                                )}
                            </span>
                            {label}
                        </Link>
                    );
                })}
                <button type="button" onClick={onMoreClick} className={`${item} text-ink-soft`}>
                    <span className="grid h-8 w-12 place-items-center"><IconDots size={25} /></span>
                    Más
                </button>
            </div>
        </nav>
    );
}
