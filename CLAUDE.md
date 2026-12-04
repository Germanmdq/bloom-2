# Bloom

Café: POS para el local + carta pública y cuenta de clientes. Los mensajes del dueño son en español rioplatense.

## Stack
- Next.js (App Router) en Vercel + Supabase (proyecto `zcgctaqzqcpqopforttc`).
- Producción: https://bloom-2-drab.vercel.app (rama `main` = producción).
- Variables para los avisos push: `NEXT_PUBLIC_VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY` (sin ellas, "Mi pedido" funciona igual con la pantalla en vivo).
- No migramos a Cloudflare.

## Producción
- **"bloom nuevo" (`zcgctaqzqcpqopforttc`) es la base de PRODUCCIÓN desde el 2/12/2026 a las 9 (ventas reales). Nada la reemplaza ni la borra.** Solo cambios aditivos, con aprobación del dueño, en una transacción verificada.
- La sincronización desde "bloom final" está archivada en `scripts/_archivado/` y no se corre nunca (borraba todo "bloom nuevo").
- Otros scripts viejos de `scripts/` (semillas, migración de proyecto, limpieza, rotar contraseñas, crear admins) se escribieron antes de producción: no correrlos sin revisar qué escriben y sin aprobación.
- **Sistema viejo (NO SE TOCA):** repo `Germanmdq/bloom`, Vercel `bloom` (https://bloom-khaki-rho.vercel.app), base "bloom final" (`elvifblvjvcbwabhrlco`). A esa base solo se le hacen lecturas (`--read-only`). No usar `supabase db dump` ahí (puede crear un rol).

## Estados del pedido
- `recibido → tomado → listo` (`en_camino` si es delivery) `→ entregado`, más `cancelado`. No hay "en preparación": tomado ya es "lo estamos preparando" (los viejos se leen como tomado; migración `20261206`). `pending_payment` es técnico: pago online sin terminar. Todo en `lib/orders/estados.ts`; la base los valida.
- El estado se cambia con `/api/orders/estado` (función `cambiar_estado_pedido`). Cocina y pedido se sincronizan con triggers. Estado y cobro (`paid`) son cosas distintas.
- **Editar un pedido** ("Editar pedido" en la tarjeta; `/api/orders/editar` → `editar_pedido`): productos, cantidades, nota, medio de pago y dirección. La base recalcula el total, ajusta el stock solo por la diferencia y solo si ya se había descontado (`orders.stock_descontado`; al cobrar un pedido web se descuenta una vez con `cobrar_stock_pedido`), el saldo lo mueve `orders_saldo`, y si ya estaba cobrado anota la diferencia en `diferencia_cobro`. Quién y cuándo, en `orders.ediciones`. Un cancelado no se edita.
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
- **Inicio (disposición fija):** los dos botones (TAKE AWAY / SALÓN), el video solo en su propio bloque (nunca detrás de los botones) y el plato del día. Con sesión y un pedido anterior, en lugar del video va la card "Repetir último pedido" (`/api/ultimo-pedido`, precios actuales del catálogo). Sin "Ver Menú Completo".
- **Mi cuenta** (`components/cuenta/VistaCuenta.tsx`) son 4 cards: pedido en curso, mis pedidos, cuenta corriente y mis datos. Es la misma pantalla que "Ver como lo ve el cliente".
- **Nombres de pedidos:** siempre con `lib/orders/etiqueta.ts` ("Mesa 7", "Retiro · Ana", "Delivery · Ana") y `#numero_dia`. Los ids internos nunca se muestran. Mesas reales: `lib/mesas.ts`.
- **Tiempo real:** todo canal se abre con `enVivo()` (`lib/supabase/en-vivo.ts`), que pone la sesión antes de suscribirse. El cliente usa `usePedidoEnVivo`.
- **Medios al confirmar** (en este orden): Pago online, Efectivo y Cuenta corriente (solo cliente con sesión y solo delivery; `/api/orders` pone `cuenta_corriente=true` y el saldo lo mueve `orders_saldo`).
- **Pago y estado van por separado.** Web en efectivo o tarjeta: `payment_method` CASH o CARD, `paid=false`, sigue el circuito normal y se cobra al entregar ("Marcar cobrado" en Pedidos web, `/api/orders/paid`). A cuenta corriente: `cuenta_corriente=true` (necesita cliente). Solo Mercado Pago sin confirmar queda en `pending_payment`: no va a cocina y se puede cancelar.
- **Sesión:** dura hasta "Cerrar sesión" (el refresh token de Supabase no vence: sin límite de tiempo ni de inactividad; la cookie dura 400 días y se renueva en cada visita, también desde `/api/cuenta`, `/api/mi-pedido` y `/api/ultimo-pedido`) (al final de Mi cuenta, con confirmación; es la única salida). `proxy.ts` vuelve a escribir la cookie con 400 días en cada pantalla, porque Safari recorta a 7 días las que escribe la página. En iPhone, la app instalada tiene su propia sesión: se entra una vez ahí.
- **Saldo del cliente:** si no debe, Mi cuenta no muestra nada de la cuenta corriente; si debe, "Tenés un saldo de $X" (mismo `profiles.balance` que el panel).
- **Personal:** se ingresa con teléfono y contraseña; el teléfono de una cuenta del personal tiene prioridad sobre fichas de clientes con el mismo número (dos del personal no pueden compartirlo). En Personal se cargan teléfono y contraseña de cada uno; los errores dicen qué pasó ("Contraseña incorrecta", "Ese teléfono no es del personal"). Las contraseñas usan `PasswordInput` (ojito, sin mayúscula ni corrección automática).
- **Aviso de pedido nuevo** (`PedidosSinTomar` en el layout del panel): banda arriba (centrada sobre el contenido, hasta 600 px, en la compu, a todo el ancho en el celular), sin fondo oscuro y sin bloquear nada; en el celular corre la pantalla hacia abajo (`--aviso-alto`, `data-bajo-aviso`). Una línea con número, tipo, nombre y total, "Ver" (despliega el detalle) y "Aceptar". Persiste en todas las pantallas y suena cada 5 s hasta aceptar; con varios, "1 de N". Con la pestaña de fondo: el título titila y sale una notificación del sistema (`requireInteraction`), y por push (`push_staff`, se envía desde `enviarACocina`). El permiso se pide una vez con un cartel (`AvisosDelSistema`).
- **Tarjetas de pedidos** (`components/dashboard/TarjetasPedido.tsx`): altas como la tarjeta de una mesa (150/170 px): número, tipo y nombre con el total; lo que contiene (los primeros 2 productos y un desplegable "Ver todo" con todos, sus notas y la nota del pedido); al pie, chips de estado y pago con el botón de la próxima acción.
- **Cocina** (`app/dashboard/kitchen/page.tsx`): cada comanda entra cerrada, con un desplegable "Ver pedido · N productos" (resumen en una línea); abierta muestra productos, notas e "Imprimir Comanda". El botón de estado se ve siempre. Tocarla abre el detalle en un panel a la derecha (440 px en compu, 336 en tablet; la grilla se achica y la tarjeta queda marcada) o una hoja desde abajo en el celular: productos, nota, contacto, pago, "¿Cómo pagó?", historial sin repetidos y al pie la próxima acción, "Editar pedido" y "Cancelar pedido". Secciones: Nuevos, En curso, Entregados sin cobrar.
- **Encabezado del panel** ("Panel / Mesas"): nombres en castellano en `TITULOS` de `DashboardClientLayout.tsx`; una pantalla nueva se agrega ahí.
- **Pestañas de pedidos** (Mesas y Pedidos web): Salón · Delivery (`lib/orders/pestana.ts`). Salón son las mesas de siempre; Delivery, las tarjetas de pedidos web (un retiro viejo abierto aparece ahí). Se recuerda la última; al aceptar un pedido se abre la suya.
- **Pago online:** solo para llevar y solo si está configurado en el servidor (`lib/payments/disponible.ts`). Un pedido sin pagar no va a cocina; entra cuando se aprueba el pago (`lib/orders/comanda.ts`).
- Celular primero: lo esencial sin scroll, textos grandes y botones obvios.
- **Deuda:** el cliente la ve solo en `/cuenta` → "Mi cuenta corriente", con tono neutro ("Saldo pendiente: $X"). En el panel, "Total adeudado" va solo en Clientes y en Informes. Nada de etiquetas de deuda en mesas ni POS.
- El aviso de stock bajo va solo en las pantallas de stock (en el menú, un número chico).

## Modalidad del pedido (`lib/menu/modalidad.ts`)
- "Para llevar" o "Salón" se elige al inicio y manda en la carta, el carrito y el pedido. El QR de mesa la fija en "Salón".
- Para llevar: **solo delivery** (con dirección); no hay retiro en el local (desde el 2/12/2026; los pedidos viejos de retiro se siguen viendo como "Retiro · Ana"). En el local: mesa.
- "Cafetería Delivery" (para llevar) y "Cafetería" (salón) nunca aparecen juntas. `nombrePublico()` saca "Delivery" solo al mostrar.
- Una categoría que no está en las listas no se muestra. Dudas en `~/Documents/bloom-2-revisar/productos-modalidad.md`: no adivinar.
- `/api/orders` toma nombre y precio de la base y rechaza productos de otra modalidad. Nunca confía en el precio del teléfono.
- Si cambia la estructura de la carta, cambiar `MENU_CACHE_VERSION`.

## Café gratis (`lib/fidelidad.ts`)
- Cada 10 cafés comprados, el siguiente es gratis y se descuenta solo: en la app (cliente con sesión, delivery: `/api/orders`) y en el POS (cliente elegido, al cobrar: `OrderSheet`). Los pedidos web ya llegan con el gratis aplicado.
- Se cuentan cafés (café, cortado, lágrima, capuchino, submarino, chocolatada; no té ni mate), no pedidos. Todos arrancan en 0 el 4/12/2026 (`INICIO_FIDELIDAD`); lo anterior no cuenta. Gratis va el más barato del pedido.
- El café gratis es una línea aparte con precio 0 y `gratis: true`: el total, el stock y la edición salen solos, y los usados se cuentan de ahí. El editor y `/api/orders/editar` no la juntan con las unidades pagas.
- No cuentan cancelados, pagos online sin terminar, abonos ni pedidos por QR de mesa (`es_comanda`: cuenta la venta que crea el POS al cerrar la mesa).
- `profiles.coffee_stamps` (sellos viejos del POS) ya no se usa ni se actualiza.

## Reservas
- Tabla `reservations` (solo en "bloom nuevo"). El cliente crea las suyas con su sesión; el personal ve y gestiona todas en `/dashboard/reservations`. Sin clave foránea a usuarios a propósito, para que sobrevivan a la sincronización.

## Velocidad
- RLS: llamar a las funciones como `(SELECT public.is_staff())`, para que se calculen una vez por consulta y no por fila.
- Sesión: `auth.getClaims()` (verifica la firma sin viaje). El rol se lee siempre de la base (`requireDashboardAdmin`).
- Nada de traer todos los pedidos: acotar por fecha, paginar y pedir solo las columnas que se usan. Lo pesado (Excel, gráficos, POS) se carga cuando hace falta.
- Al cobrar, el stock va en una sola llamada (`descontar_stock_venta`). Los botones muestran el cambio al tocarlos y lo deshacen si el servidor lo rechaza.

## Forma de trabajo
- Cada cambio terminado se despliega a producción: mergear a `main` y verificar que el deploy de Vercel quede en Ready.
- Antes de desplegar tienen que pasar build, tsc y tests (`npm run build`, `npx tsc --noEmit`, `node --test lib/phone.test.mjs lib/getnet.test.mjs lib/agent/core.test.mjs lib/agent/order.test.mjs lib/os/core.test.mjs lib/orders/estados.test.mjs lib/fechas.test.mjs lib/menu/modalidad.test.mjs lib/fidelidad.test.mjs`). Si algo falla, no desplegar y avisar.
- Nunca correr migraciones SQL ni modificar o borrar datos reales sin aprobación explícita del dueño.
- Nunca imprimir ni guardar la clave `service_role` ni otros secretos; las credenciales van solo en variables de entorno de Vercel.

## Acceso
- Una sola entrada: `/acceso`. Un solo campo de teléfono: si es del personal, pide la contraseña; si es cliente, entra directo. No se pregunta nada más hasta cerrar sesión. El teléfono del personal se carga en Dashboard → Personal. Es personal quien tiene `is_customer = false`: los clientes también tienen un `role` guardado.
- Los teléfonos se comparan por `profiles.tel_norm`. Si está repetido, no se entra a ninguna cuenta: hay que hablar con el local.
- Clientes entran sin contraseña; el staff (ADMIN, MANAGER, WAITER, KITCHEN) entra con contraseña (`/api/auth/staff-login`).
- Admin: teléfono 2236151152. La contraseña se cambia en `/dashboard/password`.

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
- Definir la modalidad de los productos dudosos (`~/Documents/bloom-2-revisar/productos-modalidad.md`).
- Teléfonos de clientes repetidos o incompletos: revisarlos a mano antes de abrir (no se corrigen solos).
- Login sin contraseña: quien conozca el teléfono de un cliente puede entrar a su cuenta (no hay código por SMS).
- Migración `supabase/migrations/20261031000000_proveedores_gastos_os.sql` (proveedores, compras, gastos, pagos y registro de la API de Bloom OS): sin ejecutar, espera aprobación.
- Ya aplicada en "bloom nuevo": `20261202000000_reservas_y_velocidad.sql` (2026-11-30).
- Ya aplicada en "bloom nuevo": `20261206000000_sin_preparacion_y_edicion.sql` (2026-12-02): sin "en preparación" (1 pedido pasó a tomado) y pedidos editables.
- Ya aplicada en "bloom nuevo": `20261205000000_push_personal.sql` (2026-12-02): suscripciones push del personal.
- Importados en "bloom nuevo" (2026-12-02): los 100 pedidos que el local cargó en "bloom final" después de la copia (1/12 y 2/12 hasta las 9:25), con saldos verificados.
- Ya aplicada en "bloom nuevo": `20260929000000_invoice_capture_qr.sql` (2026-12-02): carga de facturas por QR (Compras).
- Ya aplicada en "bloom nuevo": `20261204000000_pagos_avisos_y_estados.sql` (2026-12-01): tabla `menu_notifications` y mensajes claros en `cambiar_estado_pedido` (un pago online sin terminar se puede cancelar).
- Ya aplicada en "bloom nuevo": `20261203000000_numero_de_pedido.sql` (2026-12-01): número corto por día (`orders.numero_dia`).
- Ya aplicada en "bloom nuevo": `20261201000000_base_unificada.sql` (2026-11-30), con la primera copia verificada.
- Ya aplicada: `20261027000000_acceso_clientes.sql` (RLS por cliente, 2026-10-30). Reversión en `~/Proyectos/bloom-2-backups/revertir-acceso-clientes.sql`.
- Interfaz de proveedores y gastos en el dashboard de Bloom y POS conversacional.
