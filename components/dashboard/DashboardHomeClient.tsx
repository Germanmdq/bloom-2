"use client";

import { etiquetaPedido, numeroPedido } from "@/lib/orders/etiqueta";
import { arsFormatter } from "@/lib/format";
import dynamic from "next/dynamic";
import { useQuery } from "@tanstack/react-query";
import { leerResumen } from "./ResumenNegocio";
import { usePedidosWeb } from "./PedidosWeb";
import { rangoPeriodo } from "@/lib/fechas";
import { useUserRole } from "@/lib/hooks/use-pos-data";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { IconArrowRight, IconCalendar, IconChartBar, IconCurrencyDollar, IconLayoutGrid, IconLoader2, IconPackage, IconShoppingBag, IconTrendingUp, IconUsers } from "@tabler/icons-react";

/** El gráfico pesa mucho: se baja después de mostrar los números. */
const VentasSemana = dynamic(() => import("./VentasSemana"), { ssr: false, loading: () => <div className="h-full" /> })

type Order = { id: string; created_at: string; customer_name?: string | null; total?: number | null; status?: string | null; order_type?: string | null; table_id?: number | null; numero_dia?: number | null; origen?: string | null; delivery_type?: string | null };
const money = arsFormatter;
const orderLabel = (order: Order) => [numeroPedido(order), etiquetaPedido(order)].filter(Boolean).join(" ");

type Dia = { dia: string; total: number; cantidad: number };

export function DashboardHomeClient() {
  const { data: role, isLoading: loadingRole } = useUserRole();
  const encargado = role === "ADMIN" || role === "MANAGER";
  const { pedidos } = usePedidosWeb();

  const hoyQ = useQuery({ queryKey: ["resumen", "hoy"], queryFn: () => leerResumen("hoy"), enabled: encargado, staleTime: 30_000, refetchInterval: 60_000 });
  const semanaQ = useQuery({
    queryKey: ["resumen", "7dias"],
    enabled: encargado,
    staleTime: 60_000,
    queryFn: async () => {
      const { desde, hasta } = rangoPeriodo("hoy");
      const { data, error } = await createClient().rpc("resumen_ventas", { p_desde: new Date(desde.getTime() - 6 * 86_400_000).toISOString(), p_hasta: hasta.toISOString() });
      if (error) throw error;
      const porDia = new Map(((data.dias ?? []) as Dia[]).map((d) => [d.dia, Number(d.total)]));
      return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(desde.getTime() - (6 - i) * 86_400_000);
        const clave = d.toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
        return { label: d.toLocaleDateString("es-AR", { weekday: "short", timeZone: "America/Argentina/Buenos_Aires" }).replace(".", ""), ventas: porDia.get(clave) ?? 0 };
      });
    },
  });
  const recientesQ = useQuery({
    queryKey: ["ventas-recientes"],
    enabled: encargado,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("orders")
        .select("id, created_at, customer_name, total, status, order_type, table_id, numero_dia, origen, delivery_type")
        .eq("es_abono", false).eq("es_comanda", false).not("status", "in", "(cancelado,pending_payment)")
        .order("created_at", { ascending: false })
        .limit(5);
      if (error) throw error;
      return data as Order[];
    },
  });

  const hoy = hoyQ.data;
  const loading = hoyQ.isLoading || recientesQ.isLoading;
  const error = hoyQ.error || semanaQ.error || recientesQ.error ? "revisá la conexión." : "";
  const chartData = semanaQ.data ?? [];
  const orders = recientesQ.data ?? [];
  const stats = [
    { label: "Ventas de hoy", value: money.format(hoy?.ventas ?? 0), detail: `${hoy?.cantidad ?? 0} pedidos registrados`, icon: IconCurrencyDollar, accent: "text-emerald-700 bg-emerald-50" },
    { label: "Ticket promedio", value: money.format(hoy?.cantidad ? hoy.ventas / hoy.cantidad : 0), detail: "Promedio de la jornada", icon: IconTrendingUp, accent: "text-sky-700 bg-sky-50" },
    { label: "Pedidos activos", value: String(pedidos.length), detail: "En salón, retiro o delivery", icon: IconShoppingBag, accent: "text-violet-700 bg-violet-50" },
    { label: "Operación", value: "Abierta", detail: "Gestioná mesas y cobros", icon: IconLayoutGrid, accent: "text-amber-700 bg-amber-50" },
  ];

  if (loadingRole) return <div className="grid h-64 place-items-center"><IconLoader2 className="animate-spin text-text-secondary" size={32} /></div>;
  if (!encargado) return <section className="grid gap-4 md:grid-cols-3">
    <QuickLink href="/dashboard/pedidos" icon={IconShoppingBag} title="Pedidos web" description="Tomá y avanzá los pedidos." />
    <QuickLink href="/dashboard/tables" icon={IconLayoutGrid} title="Mesas" description="Abrí mesas, cargá consumos y cobrá." />
    <QuickLink href="/dashboard/kitchen" icon={IconPackage} title="Cocina" description="Comandas en preparación." />
  </section>;

  return <div className="space-y-6 pb-6">
    <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-sm font-medium text-accent-600">Centro de control</p><h1 className="mt-1 text-2xl font-semibold tracking-tight text-text-primary md:text-3xl">Buen día, equipo Bloom</h1><p className="mt-1 text-sm text-text-secondary">Así está funcionando el local hoy.</p></div><div className="flex items-center gap-2 text-sm text-text-secondary"><IconCalendar size={17} /> {new Date().toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" })}</div></section>
    {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">No fue posible actualizar las métricas: {error}</div>}
    <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{stats.map(({ label, value, detail, icon: Icon, accent }) => <div key={label} className="rounded-xl border border-border-table bg-background-primary-default p-5 shadow-sm"><div className="flex items-start justify-between"><p className="text-sm font-medium text-text-secondary">{label}</p><span className={`grid h-9 w-9 place-items-center rounded-lg ${accent}`}><Icon size={19} /></span></div>{loading ? <IconLoader2 className="mt-5 animate-spin text-text-secondary" size={23} /> : <p className="mt-5 text-2xl font-semibold tracking-tight text-text-primary">{value}</p>}<p className="mt-1 text-xs text-text-secondary">{detail}</p></div>)}</section>
    <section className="grid gap-6 xl:grid-cols-5"><div className="rounded-xl border border-border-table bg-background-primary-default p-5 shadow-sm xl:col-span-3"><div className="mb-5 flex items-start justify-between"><div><h2 className="font-semibold text-text-primary">Ventas de la semana</h2><p className="mt-1 text-sm text-text-secondary">Ingresos diarios de los últimos 7 días.</p></div><IconChartBar className="text-text-secondary" size={20} /></div><div className="h-64">{loading ? <div className="grid h-full place-items-center"><IconLoader2 className="animate-spin text-text-secondary" /></div> : <VentasSemana data={chartData} />}</div></div>
      <div className="rounded-xl border border-border-table bg-background-primary-default p-5 shadow-sm xl:col-span-2"><div className="flex items-center justify-between"><div><h2 className="font-semibold text-text-primary">Pedidos recientes</h2><p className="mt-1 text-sm text-text-secondary">Últimas operaciones registradas.</p></div><Link href="/dashboard/orders" className="text-sm font-medium text-accent-600 hover:underline">Ver todos</Link></div><div className="mt-4 divide-y divide-border-table">{loading ? <div className="grid h-44 place-items-center"><IconLoader2 className="animate-spin text-text-secondary" /></div> : orders.length === 0 ? <p className="py-10 text-center text-sm text-text-secondary">Todavía no hay pedidos para mostrar.</p> : orders.slice(0, 5).map((order) => <Link href="/dashboard/orders" key={order.id} className="flex items-center gap-3 py-3 transition hover:bg-background-secondary-default"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-background-secondary-default text-xs font-semibold text-text-secondary">{orderLabel(order).slice(0, 1).toUpperCase()}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-text-primary">{orderLabel(order)}</span><span className="block text-xs text-text-secondary">{new Date(order.created_at).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })} · {order.order_type ?? "Local"}</span></span><span className="text-sm font-semibold text-text-primary">{money.format(Number(order.total ?? 0))}</span></Link>)}</div></div></section>
    <section className="grid gap-4 md:grid-cols-3"><QuickLink href="/dashboard/tables" icon={IconLayoutGrid} title="Administrar mesas" description="Abrí mesas, cargá consumos y cobrá." /><QuickLink href="/dashboard/compras-y-stock" icon={IconPackage} title="Compras y stock" description="Revisá insumos, movimientos y alertas." /><QuickLink href="/dashboard/clientes" icon={IconUsers} title="Clientes" description="Consultá saldos, pedidos e historial." /></section>
  </div>;
}

function QuickLink({ href, icon: Icon, title, description }: { href: string; icon: typeof IconLayoutGrid; title: string; description: string }) { return <Link href={href} className="group flex items-center gap-4 rounded-xl border border-border-table bg-background-primary-default p-5 shadow-sm transition hover:border-[#a8c9b8] hover:shadow-md"><span className="grid h-10 w-10 place-items-center rounded-lg bg-[#eef4f0] text-accent-700"><Icon size={20} /></span><span className="min-w-0 flex-1"><span className="block font-medium text-text-primary">{title}</span><span className="mt-0.5 block text-sm text-text-secondary">{description}</span></span><IconArrowRight size={18} className="text-text-secondary transition group-hover:translate-x-1 group-hover:text-accent-700" /></Link>; }
