import { redirect } from "next/navigation";
import { DashboardClientLayout } from "@/components/dashboard/DashboardClientLayout";
import { requireDashboardAdmin } from "@/lib/dashboard/require-admin-api";

export default async function DashboardLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const personal = await requireDashboardAdmin();
  if (!personal) redirect("/acceso?redirect=/dashboard");
  return <DashboardClientLayout role={personal.role}>{children}</DashboardClientLayout>;
}
