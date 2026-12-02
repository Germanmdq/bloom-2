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
- **No borra:** las reservas (`TABLAS_PROPIAS`), los ajustes de bloom-2 (salvo el plato del día, que viene de "bloom final") ni los teléfonos cargados al personal. Una tabla propia nueva se agrega a `TABLAS_PROPIAS`.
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
- **Interfaz: BoardUI** (elegida por el dueño el 2026-12-01; reemplaza la referencia visual `6855347`). Solo la parte gratuita (MIT), nada de BoardUI Pro. Versión, licencia y cambios propios en `styles/boardui/README.md`. No usar su CLI.
- Colores y letra: variables de `styles/boardui` (por ejemplo, `bg-background-primary-default`, `text-text-primary`). Acento: verde de Bloom (`app/globals.css`). Componentes en `components/base`; botones y campos con `size="large"` (48 px). `Button` usa `type="button"`: en un formulario hay que poner `type="submit"`.
- Estilos propios: `app/bloom-ui.css`, `app/menu/menu-pwa.css` y `app/dashboard/dashboard.css`, siempre dentro de `@layer components`, para que no tapen las clases ni los colores de las mesas.
- **Inicio (disposición fija):** los dos botones (TAKE AWAY / SALÓN), el video solo en su propio bloque (nunca detrás de los botones) y el plato del día. Sin "Ver Menú Completo".
- **Mi cuenta** (`components/cuenta/VistaCuenta.tsx`) son 4 cards: pedido en curso, mis pedidos, cuenta corriente y mis datos. Es la misma pantalla que "Ver como lo ve el cliente".
- **Nombres de pedidos:** siempre con `lib/orders/etiqueta.ts` ("Mesa 7", "Retiro · Ana", "Delivery · Ana") y `#numero_dia`. Los ids internos nunca se muestran. Mesas reales: `lib/mesas.ts`.
- **Tiempo real:** todo canal se abre con `enVivo()` (`lib/supabase/en-vivo.ts`), que pone la sesión antes de suscribirse. El cliente usa `usePedidoEnVivo`.
- **Pago y estado van por separado.** Web en efectivo o tarjeta: `payment_method` CASH o CARD, `paid=false`, sigue el circuito normal y se cobra al entregar ("Marcar cobrado" en Pedidos web, `/api/orders/paid`). A cuenta corriente: `cuenta_corriente=true` (necesita cliente). Solo Mercado Pago sin confirmar queda en `pending_payment`: no va a cocina y se puede cancelar.
- **Personal:** se ingresa con teléfono y contraseña; los errores dicen qué pasó ("Contraseña incorrecta", "Ese teléfono no es del personal"). Las contraseñas usan `PasswordInput` (ojito, sin mayúscula ni corrección automática).
- **Pago online:** solo para llevar y solo si está configurado en el servidor (`lib/payments/disponible.ts`). Un pedido sin pagar no va a cocina; entra cuando se aprueba el pago (`lib/orders/comanda.ts`).
- Celular primero: lo esencial sin scroll, textos grandes y botones obvios.
- **Deuda:** el cliente la ve solo en `/cuenta` → "Mi cuenta corriente", con tono neutro ("Saldo pendiente: $X"). En el panel, "Total adeudado" va solo en Clientes y en Informes. Nada de etiquetas de deuda en mesas ni POS.
- El aviso de stock bajo va solo en las pantallas de stock (en el menú, un número chico).

## Modalidad del pedido (`lib/menu/modalidad.ts`)
- "Para llevar" o "Salón" se elige al inicio y manda en la carta, el carrito y el pedido. El QR de mesa la fija en "Salón".
- Para llevar: retiro o delivery, nunca mesa. En el local: mesa.
- "Cafetería Delivery" (para llevar) y "Cafetería" (salón) nunca aparecen juntas. `nombrePublico()` saca "Delivery" solo al mostrar.
- Una categoría que no está en las listas no se muestra. Dudas en `~/Documents/bloom-2-revisar/productos-modalidad.md`: no adivinar.
- `/api/orders` toma nombre y precio de la base y rechaza productos de otra modalidad. Nunca confía en el precio del teléfono.
- Si cambia la estructura de la carta, cambiar `MENU_CACHE_VERSION`.

## Reservas
- Tabla `reservations` (solo en "bloom nuevo"). El cliente crea las suyas con su sesión; el personal ve y gestiona todas en `/dashboard/reservations`. Sin clave foránea a usuarios a propósito, para que sobrevivan a la sincronización.

## Velocidad
- RLS: llamar a las funciones como `(SELECT public.is_staff())`, para que se calculen una vez por consulta y no por fila.
- Sesión: `auth.getClaims()` (verifica la firma sin viaje). El rol se lee siempre de la base (`requireDashboardAdmin`).
- Nada de traer todos los pedidos: acotar por fecha, paginar y pedir solo las columnas que se usan. Lo pesado (Excel, gráficos, POS) se carga cuando hace falta.
- Al cobrar, el stock va en una sola llamada (`descontar_stock_venta`). Los botones muestran el cambio al tocarlos y lo deshacen si el servidor lo rechaza.

## Forma de trabajo
- Cada cambio terminado se despliega a producción: mergear a `main` y verificar que el deploy de Vercel quede en Ready.
- Antes de desplegar tienen que pasar build, tsc y tests (`npm run build`, `npx tsc --noEmit`, `node --test lib/phone.test.mjs lib/getnet.test.mjs lib/agent/core.test.mjs lib/agent/order.test.mjs lib/os/core.test.mjs lib/orders/estados.test.mjs lib/fechas.test.mjs lib/menu/modalidad.test.mjs`). Si algo falla, no desplegar y avisar.
- Nunca correr migraciones SQL ni modificar o borrar datos reales sin aprobación explícita del dueño.
- Nunca imprimir ni guardar la clave `service_role` ni otros secretos; las credenciales van solo en variables de entorno de Vercel.

## Acceso
- Una sola entrada: `/acceso`. Un solo campo de teléfono: si es del personal, pide la contraseña; si es cliente, entra directo. No se pregunta nada más hasta cerrar sesión. El teléfono del personal se carga en Dashboard → Personal. Es personal quien tiene `is_customer = false`: los clientes también tienen un `role` guardado.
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
- Definir la modalidad de los productos dudosos (`~/Documents/bloom-2-revisar/productos-modalidad.md`).
- Teléfonos de clientes repetidos o incompletos: revisarlos a mano antes de abrir (no se corrigen solos).
- Login sin contraseña: quien conozca el teléfono de un cliente puede entrar a su cuenta (no hay código por SMS).
- Migración `supabase/migrations/20261031000000_proveedores_gastos_os.sql` (proveedores, compras, gastos, pagos y registro de la API de Bloom OS): sin ejecutar, espera aprobación.
- Ya aplicada en "bloom nuevo": `20261202000000_reservas_y_velocidad.sql` (2026-11-30).
- Ya aplicada en "bloom nuevo": `20260929000000_invoice_capture_qr.sql` (2026-12-02): carga de facturas por QR (Compras).
- Ya aplicada en "bloom nuevo": `20261204000000_pagos_avisos_y_estados.sql` (2026-12-01): tabla `menu_notifications` y mensajes claros en `cambiar_estado_pedido` (un pago online sin terminar se puede cancelar).
- Ya aplicada en "bloom nuevo": `20261203000000_numero_de_pedido.sql` (2026-12-01): número corto por día (`orders.numero_dia`).
- Ya aplicada en "bloom nuevo": `20261201000000_base_unificada.sql` (2026-11-30), con la primera copia verificada.
- Ya aplicada: `20261027000000_acceso_clientes.sql` (RLS por cliente, 2026-10-30). Reversión en `~/Proyectos/bloom-2-backups/revertir-acceso-clientes.sql`.
- Interfaz de proveedores y gastos en el dashboard de Bloom y POS conversacional.
