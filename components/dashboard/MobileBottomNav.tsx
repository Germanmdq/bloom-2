"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useReservasPendientes } from "./useReservasPendientes";
import { usePedidosWeb } from "./PedidosWeb";
import { IconLayoutGrid, IconShoppingBag, IconListCheck, IconCalendar, IconDots, IconUsers } from "@tabler/icons-react";

const mainLinks = [
    { href: "/dashboard/pedidos",      label: "Pedidos",  icon: IconShoppingBag },
    { href: "/dashboard/tables",       label: "Mesas",    icon: IconLayoutGrid },
    { href: "/dashboard/clientes",     label: "Clientes", icon: IconUsers },
    { href: "/dashboard/reservations", label: "Reservas", icon: IconCalendar },
    { href: "/dashboard/orders",       label: "Historial", icon: IconListCheck },
];

interface MobileBottomNavProps {
    onMoreClick: () => void;
}

export function MobileBottomNav({ onMoreClick }: MobileBottomNavProps) {
    const pathname = usePathname();
    const { sinTomar } = usePedidosWeb();
    const { data: reservas = 0 } = useReservasPendientes();

    return (
        <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-white/95 backdrop-blur-xl border-t border-border-table safe-area-pb">
            <div className="flex items-stretch h-16">
                {mainLinks.map(({ href, label, icon: Icon }) => {
                    const isActive = pathname.startsWith(href);
                    return (
                        <Link
                            key={href}
                            href={href}
                            className={`flex-1 flex flex-col items-center justify-center gap-0.5 transition-colors ${
                                isActive ? "text-text-primary" : "text-text-secondary"
                            }`}
                        >
                            <div className={`relative p-1.5 rounded-xl transition-colors ${isActive ? "bg-accent-100" : ""}`}>
                                <Icon size={20} strokeWidth={isActive ? 2.5 : 1.8} />
                                {href === "/dashboard/pedidos" && sinTomar.length > 0 && (
                                    <span className="absolute -right-2 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1 text-xs font-semibold text-white">{sinTomar.length}</span>
                                )}
                                {href === "/dashboard/reservations" && reservas > 0 && (
                                    <span className="absolute -right-2 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-amber-400 px-1 text-xs font-semibold text-text-primary">{reservas}</span>
                                )}
                            </div>
                            <span className={`text-xs font-semibold ${isActive ? "text-text-primary" : "text-text-secondary"}`}>
                                {label}
                            </span>
                        </Link>
                    );
                })}

                {/* Más */}
                <button
                    onClick={onMoreClick}
                    className="flex-1 flex flex-col items-center justify-center gap-0.5 text-text-secondary"
                >
                    <div className="relative p-1.5 rounded-xl">
                        <IconDots size={20} strokeWidth={1.8} />
                    </div>
                    <span className="text-xs font-semibold">Más</span>
                </button>
            </div>
        </nav>
    );
}
