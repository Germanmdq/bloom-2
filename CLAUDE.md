# Bloom

Café: POS para el local + carta pública y cuenta de clientes. Los mensajes del dueño son en español rioplatense.

## Stack
- Next.js (App Router) en Vercel + Supabase (proyecto `zcgctaqzqcpqopforttc`).
- Producción: https://bloom-2-drab.vercel.app (rama `main` = producción).
- Variables para los avisos push: `NEXT_PUBLIC_VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY` (sin ellas, "Mi pedido" funciona igual con la pantalla en vivo).
- No migramos a Cloudflare.

## Sistema nuevo y sistema viejo
- **Nuevo (el único que se trabaja):** este repo, Vercel `bloom-2`, base "bloom nuevo" (`zcgctaqzqcpqopforttc`).
- **Viejo (NO SE TOCA):** repo `Germanmdq/bloom`, Vercel `bloom` (https://bloom-khaki-rho.vercel.app), base "bloom final" (`elvifblvjvcbwabhrlco`). Es el que usa hoy el local. A esa base solo se le hacen lecturas (`--read-only`): cero escrituras, reglas o migraciones. No usar `supabase db dump` ahí (puede crear un rol).
- Plan: aplicar la migración en "bloom nuevo" → `npm run sync:desde-final` → probar → desplegar → repetir la sincronización con el local cerrado, justo antes de empezar a usar bloom-2.

## Sincronización desde "bloom final"
- `npm run sync:desde-final`: **borra todo** "bloom nuevo" (usuarios incluidos, sin backup) y carga la copia completa. Pide escribir `SI`. No correrlo sin un "SI" explícito del dueño en ese momento, y **nunca después de empezar a usar bloom-2** (borraría los pedidos reales).
- `-- --revisar`: compara las dos bases y lista los saldos que no cuadran; no escribe nada.
- `-- --conservar-admin=TELÉFONO`: conserva además esa cuenta ADMIN de "bloom nuevo".
- Lee "bloom final" en una sola consulta y reemplaza en una sola operación verificada: si algo no coincide, se deshace todo. Usa la sesión de la CLI de Supabase. Durante la carga pausa los triggers de las tablas de `public` y comprueba que vuelvan a quedar activos.
- Convierte los estados viejos (`estado_original` guarda el anterior). Los pedidos copiados quedan con `origen = 'local'`.

## Estados del pedido
- `recibido → tomado → en_preparacion → listo` (`en_camino` si es delivery) `→ entregado`, más `cancelado`. `pending_payment` es técnico: pago online sin terminar. Todo en `lib/orders/estados.ts`; la base los valida.
- El estado se cambia con `/api/orders/estado` (función `cambiar_estado_pedido`). Cocina y pedido se sincronizan con triggers. Estado y cobro (`paid`) son cosas distintas.
- `origen = 'web'`: lo mandó el cliente. `es_comanda`: pedido por QR de mesa; se cobra al cerrar la mesa y no cuenta como venta.

## Cuentas corrientes (fuente única)
- Cargo = pedido a cuenta (`orders.es_cc`). Abono = pedido con el ítem `cc-payment` (`orders.es_abono`), igual que en el sistema viejo. `payments_history` no se usa.
- `profiles.balance` lo mueve **solo** el trigger `orders_saldo`: ningún código lo escribe. Los abonos se registran con `registrar_abono`.
- Estado de cada pedido: vista `v_cc_pedidos` (los abonos cubren primero lo más viejo). `orders.paid` no dice nada de un pedido a cuenta. Descuadres: `v_cc_saldos.diferencia` (se informan, no se corrigen).
- Informes: función `resumen_ventas`. Los abonos no son ventas.

## Diseño
- Base: shadcn/ui (MIT) + Radix + `cva`, adaptada a Bloom. Colores, letra, bordes y sombras en `app/globals.css` (`@theme`); componentes en `components/ui` (`button`, `field`, `card`, `choice`, `status`, `feedback`, `sheet`, `quantity`, `product-image`).
- Las pantallas usan esos componentes y los nombres de color (`brand`, `gold`, `cream`, `page`, `surface`, `sunken`, `line`, `ink`…): nada de `[#hex]` ni estilos repetidos. Títulos en Bricolage Grotesque, texto en Figtree.
- Celular primero: letra de 14px o más, botones de 44px o más y con texto en las acciones importantes.
- Estados, con un solo significado y siempre con texto: `bad` = impago o problema, `warn` = parcial o en curso, `ok` = pagado o listo. Usar `EstadoPedidoChip` y `EstadoCobroChip`. Única excepción: las tarjetas de mesas (ver "No tocar").
- El ticket impreso (`ReceiptModal`) tiene su propio diseño en negro: no usar ahí los colores de la web.

## Forma de trabajo
- Cada cambio terminado se despliega a producción: mergear a `main` y verificar que el deploy de Vercel quede en Ready.
- Antes de desplegar tienen que pasar build, tsc y tests (`npm run build`, `npx tsc --noEmit`, `node --test lib/phone.test.mjs lib/getnet.test.mjs lib/agent/core.test.mjs lib/agent/order.test.mjs lib/os/core.test.mjs lib/orders/estados.test.mjs lib/fechas.test.mjs`). Si algo falla, no desplegar y avisar.
- Nunca correr migraciones SQL ni modificar o borrar datos reales sin aprobación explícita del dueño.
- Nunca imprimir ni guardar la clave `service_role` ni otros secretos; las credenciales van solo en variables de entorno de Vercel.

## Acceso
- Una sola entrada: `/acceso`. Los clientes, por teléfono; el personal, por teléfono o email ("Soy del personal"). Es personal quien tiene `is_customer = false`: los clientes también tienen un `role` guardado.
- Los teléfonos se comparan por `profiles.tel_norm`. Si está repetido, no se entra a ninguna cuenta: hay que hablar con el local.
- Clientes entran sin contraseña; el staff (ADMIN, MANAGER, WAITER, KITCHEN) entra con contraseña (`/api/auth/staff-login`).
- Admin: teléfono 2236151152 (existe solo en "bloom nuevo": la sincronización la borra, salvo con `--conservar-admin`). La contraseña se cambia en `/dashboard/password`.

## No tocar
- Colores verde, amarillo y rojo de las tarjetas de mesas (`app/dashboard/tables/page.tsx`).
- Atajos F1–F12 del POS en computadora (`components/dashboard/OrderSheet.tsx`).
- Precios en formato argentino ($8.000): usar `lib/format.ts`, y `toLocaleString('es-AR')`.

## API para Bloom OS
- `/api/os/...` (token `BLOOM_OS_API_TOKEN`, nunca en código). Documentación en `docs/API_BLOOM_OS.md`. Las escrituras dependen de la migración `20261031000000_proveedores_gastos_os.sql` (sin ejecutar, espera aprobación).

## Pagos
- Getnet: pendiente de credenciales. El botón de pago online queda en "Próximamente".

## Cloudflare OS
- En paralelo se evalúa Cloudflare OS en `~/Proyectos/bloom-os` como capa de consultas y operación sobre Bloom. Bloom sigue siendo el sistema principal.

## Pendientes
- Falta la sincronización final (con el local cerrado, justo antes de empezar a usar bloom-2).
- Avisos push: faltan las claves VAPID en Vercel.
- `/reservations`: la tabla `reservations` no existe; el formulario avisa que no pudo guardar.
- Teléfonos de clientes repetidos o incompletos: revisarlos a mano antes de abrir (no se corrigen solos).
- Login sin contraseña: quien conozca el teléfono de un cliente puede entrar a su cuenta (no hay código por SMS).
- Migración `supabase/migrations/20261031000000_proveedores_gastos_os.sql` (proveedores, compras, gastos, pagos y registro de la API de Bloom OS): sin ejecutar, espera aprobación.
- Ya aplicada en "bloom nuevo": `20261201000000_base_unificada.sql` (2026-11-30), con la primera copia verificada.
- Ya aplicada: `20261027000000_acceso_clientes.sql` (RLS por cliente, 2026-10-30). Reversión en `~/Proyectos/bloom-2-backups/revertir-acceso-clientes.sql`.
- Interfaz de proveedores y gastos en el dashboard de Bloom y POS conversacional.
