"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/card";
import { Loading } from "@/components/ui/feedback";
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
  if (isLoading) return <Loading />;
  const encargado = role === "ADMIN" || role === "MANAGER";

  return (
    <div className="space-y-4">
      <PageHeader title={encargado ? "Resumen" : "¿Qué necesitás hacer?"} className="mb-0" />
      {encargado && <ResumenNegocio />}
      <nav aria-label="Accesos" className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {ACCESOS.filter((a) => !(a.sinCocina && role === "KITCHEN")).map(({ href, label }) => (
          <Button asChild key={href} size="lg" variant="outline" className="px-2"><Link href={href}>{label}</Link></Button>
        ))}
      </nav>
    </div>
  );
}
