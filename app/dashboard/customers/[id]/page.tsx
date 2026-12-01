import { redirect } from "next/navigation";

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/dashboard/clientes?id=${encodeURIComponent(id)}`);
}
