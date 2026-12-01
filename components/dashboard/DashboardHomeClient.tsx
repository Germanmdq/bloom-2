"use client";

import Link from "next/link";
import { IconLoader2 } from "@tabler/icons-react";
import { useUserRole } from "@/lib/hooks/use-pos-data";
import { ResumenNegocio } from "./ResumenNegocio";

const ACCESOS = [
  { href: "/dashboard/pedidos", label: "Pedidos web" },
  { href: "/dashboard/tables", label: "Mesas" },
  { href: "/dashboard/kitchen", label: "Cocina" },
  { href: "/dashboard/clientes", label: "Clientes", sinCocina: true },
];

export function DashboardHomeClient() {
  const { data: role, isLoading } = useUserRole();
  if (isLoading) return <IconLoader2 className="mx-auto my-16 animate-spin text-neutral-500" size={36} />;
  const encargado = role === "ADMIN" || role === "MANAGER";

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black text-neutral-950">{encargado ? "Resumen" : "Bloom"}</h1>
      {encargado && <ResumenNegocio />}
      <nav className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {ACCESOS.filter((a) => !(a.sinCocina && role === "KITCHEN")).map(({ href, label }) => (
          <Link key={href} href={href} className="flex min-h-[64px] items-center justify-center rounded-2xl border-2 border-[#2d4a3e] bg-white px-2 text-center text-lg font-black text-[#2d4a3e]">
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
