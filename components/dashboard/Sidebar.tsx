"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconLayoutDashboard, IconLayoutGrid, IconCoffee, IconListCheck, IconSettings, IconUsers, IconChartPie, IconToolsKitchen, IconPackage, IconMessageCircle, IconBriefcase, IconX, IconLogout, IconHome, IconQrcode, IconKey, IconShoppingBag, IconCalendar} from "@tabler/icons-react";
import { useReservasPendientes } from "@/components/dashboard/useReservasPendientes";
import { useStockBajo } from "@/lib/hooks/useStockBajo";
import { useUserRole } from "@/lib/hooks/use-pos-data";
import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";

const links = [
    { href: "/dashboard",          label: "Resumen",   icon: IconLayoutDashboard },
    { href: "/dashboard/pedidos",  label: "Pedidos web", icon: IconShoppingBag },
    { href: "/dashboard/tables",   label: "Mesas",     icon: IconLayoutGrid },
    { href: "/dashboard/reservations", label: "Reservas", icon: IconCalendar },
    { href: "/dashboard/orders",   label: "Ventas",    icon: IconListCheck },
    { href: "/dashboard/products", label: "Menú",      icon: IconCoffee },
    { href: "/dashboard/compras-y-stock", label: "Compras & Stock", icon: IconPackage },
    { href: "/dashboard/clientes", label: "Clientes",  icon: IconUsers },
    { href: "/dashboard/staff",    label: "Personal",  icon: IconBriefcase },
    { href: "/dashboard/reports",  label: "Reporte Diario", icon: IconChartPie },
    { href: "/dashboard/kitchen",  label: "Cocina",    icon: IconToolsKitchen },
    { href: "/dashboard/whatsapp", label: "WhatsApp",  icon: IconMessageCircle },
    { href: "/dashboard/qr",       label: "QR Mesas",  icon: IconQrcode },
    { href: "/dashboard/settings", label: "Ajustes",   icon: IconSettings },
    { href: "/dashboard/password", label: "Mi contraseña", icon: IconKey },
];

const HIDDEN_SECTIONS = ["WhatsApp"];

interface SidebarProps {
    open: boolean;
    onClose: () => void;
}

export function Sidebar({ open, onClose }: SidebarProps) {
    const pathname = usePathname();
    const router = useRouter();
    const { data: role = 'WAITER' } = useUserRole();
    const { data: reservas = 0 } = useReservasPendientes();
    const { data: stockBajo = [] } = useStockBajo(role === 'ADMIN' || role === 'MANAGER');
    const supabase = createClient();

    async function handleSignOut() {
        await supabase.auth.signOut();
        router.push("/acceso");
    }

    const filteredLinks = links.filter(link => {
        if (HIDDEN_SECTIONS.includes(link.label)) return false;
        
        // Administrador ve todo (menos las secciones ocultas)
        if (role === 'ADMIN' || role === 'MANAGER') return true;

        // Mozo y Cocinero solo ven "Mesas" (carga de mesas y cobrar)
        if (["Mesas", "Pedidos web", "Reservas", "Mi contraseña"].includes(link.label)) return true;
        if (role === 'KITCHEN' && link.label === "Cocina") return true;
        if (role === 'WAITER' && link.label === "Clientes") return true;

        return false;
    });

    return (
        <>
            {/* Overlay en mobile */}
            {open && (
                <div
                    className="fixed inset-0 z-30 bg-black/40 md:hidden"
                    onClick={onClose}
                />
            )}

            {/* Sidebar */}
            <div className={`
 fixed md:relative z-40 top-0 left-0 h-full
 dashboard-sidebar w-72 flex min-h-0 flex-col border-r
 transition-transform duration-300 ease-in-out
 ${open ? 'translate-x-0' : '-translate-x-full'}
 md:translate-x-0 md:w-80
 `}>
                <div className="mb-5 shrink-0 px-5 pt-5 flex items-start justify-between">
                    <div className="flex items-center gap-3">
                        <div className="grid h-9 w-9 place-items-center rounded-lg bg-accent-600 text-sm font-semibold text-white">B</div>
                        <div>
                            <h1 className="text-sm font-semibold tracking-tight text-text-primary">Bloom OS</h1>
                            <span className="text-xs text-text-secondary">Gestión del local</span>
                        </div>
                    </div>
                    {/* Botón cerrar solo en mobile */}
                    <button
                        onClick={onClose}
                        className="md:hidden w-9 h-9 flex items-center justify-center rounded-xl bg-background-secondary-default hover:bg-background-tertiary-default transition-colors"
                    >
                        <IconX size={18} />
                    </button>
                </div>

                <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3">
                    <p className="px-3 pb-2 pt-1 text-xs font-semibold text-text-secondary">Operación</p>
                    {filteredLinks.map((link) => {
                        const isActive = link.href === "/dashboard"
                            ? pathname === link.href
                            : pathname.startsWith(link.href);
                        const Icon = link.icon;
                        return (
                            <Link key={link.href} href={link.href} onClick={onClose}>
                                <div className={`flex min-h-11 items-center gap-2 rounded-2lg p-2 text-body-medium transition-colors ${isActive
                                    ? "bg-linear-to-b from-accent-500 to-accent-600 text-white shadow-nav-selected"
                                    : "text-text-primary hover:bg-background-secondary-hover"
                                }`}>
                                    <Icon size={20} className={isActive ? "text-white" : "text-foreground-icon-secondary"} />
                                    <span>{link.label}</span>
                                    {link.href === "/dashboard/reservations" && reservas > 0 && (
                                        <span className="ml-auto grid h-6 min-w-6 place-items-center rounded-full bg-amber-400 px-1 text-sm font-semibold text-text-primary" aria-label={`${reservas} por confirmar`}>{reservas}</span>
                                    )}
                                    {link.href === "/dashboard/compras-y-stock" && stockBajo.length > 0 && (
                                        <span className="ml-auto text-xs font-semibold opacity-75" aria-label={`${stockBajo.length} con poco stock`}>{stockBajo.length}</span>
                                    )}
                                </div>
                            </Link>
                        );
                    })}
                </nav>

                <div className="mt-4 shrink-0 border-t border-border-table pt-4 px-4 pb-4 space-y-3">
                    <Link href="/" onClick={onClose} className="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-text-secondary hover:bg-background-secondary-default"><IconHome size={18} /> Ver sitio público</Link>
                    <button
                        onClick={handleSignOut}
                        className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-text-secondary hover:bg-red-50 hover:text-red-500 transition-all duration-200 text-sm font-medium"
                    >
                        <IconLogout size={18} />
                        <span>Cerrar sesión</span>
                    </button>
                </div>
            </div>
        </>
    );
}
// Cache bust: Mon Apr 27 14:39:17 -03 2026
