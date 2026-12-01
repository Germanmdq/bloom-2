"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconLayoutDashboard, IconLayoutGrid, IconCoffee, IconListCheck, IconSettings, IconUsers, IconChartPie, IconToolsKitchen, IconPackage, IconMessageCircle, IconBriefcase, IconX, IconLogout, IconHome, IconQrcode, IconKey, IconShoppingBag} from "@tabler/icons-react";
import { useUserRole } from "@/lib/hooks/use-pos-data";
import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

const links = [
    { href: "/dashboard",          label: "Resumen",   icon: IconLayoutDashboard },
    { href: "/dashboard/pedidos",  label: "Pedidos web", icon: IconShoppingBag },
    { href: "/dashboard/tables",   label: "Mesas",     icon: IconLayoutGrid },
    { href: "/dashboard/orders",   label: "Ventas",    icon: IconListCheck },
    { href: "/dashboard/products", label: "Menú",      icon: IconCoffee },
    { href: "/dashboard/compras-y-stock", label: "Compras & Stock", icon: IconPackage },
    { href: "/dashboard/clientes", label: "Clientes",  icon: IconUsers },
    { href: "/dashboard/staff",    label: "Personal",  icon: IconBriefcase },
    { href: "/dashboard/reports",  label: "Informes", icon: IconChartPie },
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
        if (["Mesas", "Pedidos web", "Mi contraseña"].includes(link.label)) return true;
        if (role === 'KITCHEN' && link.label === "Cocina") return true;
        if (role === 'WAITER' && link.label === "Clientes") return true;

        return false;
    });

    return (
        <>
            {open && <div className="fixed inset-0 z-[60] bg-brand/55 md:hidden" onClick={onClose} />}

            <aside
                className={`fixed left-0 top-0 z-[70] flex h-full w-72 min-h-0 flex-col border-r border-line bg-surface transition-[transform,visibility] duration-200 md:visible md:relative md:z-40 md:translate-x-0 ${open ? "translate-x-0" : "invisible -translate-x-full"}`}
            >
                <div className="flex h-16 shrink-0 items-center justify-between px-4">
                    <span className="flex items-center gap-3">
                        <span className="grid size-10 place-items-center rounded-control bg-brand text-gold"><IconCoffee size={24} /></span>
                        <span className="font-display text-2xl font-bold text-brand">Bloom</span>
                    </span>
                    <Button size="icon" variant="ghost" onClick={onClose} aria-label="Cerrar menú" className="md:hidden"><IconX size={24} /></Button>
                </div>

                <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-2">
                    {filteredLinks.map((link) => {
                        const isActive = link.href === "/dashboard" ? pathname === link.href : pathname.startsWith(link.href);
                        const Icon = link.icon;
                        return (
                            <Link
                                key={link.href}
                                href={link.href}
                                onClick={onClose}
                                aria-current={isActive ? "page" : undefined}
                                className={`flex min-h-12 items-center gap-3 rounded-control px-4 text-lg transition-colors duration-150 ${isActive ? "bg-brand font-bold text-cream" : "font-medium text-ink hover:bg-sunken"}`}
                            >
                                <Icon size={24} className="shrink-0" />
                                {link.label}
                            </Link>
                        );
                    })}
                </nav>

                <div className="pwa-safe-bottom shrink-0 border-t border-line p-3">
                    <Button asChild variant="ghost" size="sm" block className="justify-start"><Link href="/" onClick={onClose}><IconHome size={24} /> Ver la web</Link></Button>
                    <Button variant="ghost" size="sm" block className="justify-start" onClick={handleSignOut}><IconLogout size={24} /> Cerrar sesión</Button>
                </div>
            </aside>
        </>
    );
}
