# Pruebas de punta a punta

Corren contra el sitio publicado (https://bloom-2-drab.vercel.app) con Chrome, en celular (390x844) y compu (1440x900).

```bash
npm run test:e2e
```

Sin nada más, prueban lo público: portada, carta de cada modalidad, carrito, mesas, reservas, acceso, mensajes del login, PWA.

Para el circuito completo hacen falta dos cosas, que se ponen solo para esa corrida:

- `E2E_DB=1`: crea un cliente de prueba (`PRUEBA-E2E`, teléfono 22355xxxxx) y lo borra al final con todo lo suyo. Usa la sesión de `npx supabase login`.
- `E2E_STAFF_TELEFONO` y `E2E_STAFF_CLAVE`: tu teléfono y contraseña del personal, para el login con ojito, el pop-up, los estados desde la compu, el cobro, el POS y todas las pantallas del panel.

```bash
E2E_DB=1 E2E_STAFF_TELEFONO=2231234567 E2E_STAFF_CLAVE='tu-clave' npm run test:e2e
```

Si una corrida se corta, `npm run test:e2e:limpiar` borra lo que haya quedado.
