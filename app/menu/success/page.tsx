import Link from "next/link";
import { IconCircleCheck } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";

export default function SuccessPage() {
  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-lg flex-col justify-center p-4">
      <EmptyState icon={<IconCircleCheck size={34} />} title="¡Gracias! Recibimos tu pago" description="Podés seguir tu pedido desde acá.">
        <div className="space-y-2">
          <Button asChild block><Link href="/mi-pedido">Ver mi pedido</Link></Button>
          <Button asChild block variant="soft"><Link href="/menu">Volver al menú</Link></Button>
        </div>
      </EmptyState>
    </main>
  );
}
