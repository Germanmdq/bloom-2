import { redirect } from "next/navigation";

/** Una sola entrada: /acceso (clientes y personal). */
export default function LoginPage() {
  redirect("/acceso?redirect=/dashboard");
}
