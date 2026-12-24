# 022 — Seguridad de la web

**Estado:** hecha

## Objetivo

Limitar qué puede cargar y ejecutar la web (CSP y `Permissions-Policy`), que un error no deje la
pantalla en blanco ni muestre detalles técnicos, y actualizar las dependencias de producción de la
web que están atrasadas.

## Alcance

- `Content-Security-Policy` y `Permissions-Policy` en `apps/web/vercel.json`, para todas las rutas.
- Pantalla de error para fallos de dibujo y de carga de cualquier ruta.
- Una sola recarga automática cuando falta un fragmento de código por un deploy nuevo.
- `react-router` y `zod` en su última versión del mismo mayor, con una sola versión instalada.

### Fuera de alcance

- Cambios en Supabase, `apps/mobile` o la lógica de `core` y `data`.
- Reporte de violaciones de la CSP (`report-to`) y registro de errores en un servicio externo.
- `overrides` de pnpm o actualizar otras dependencias para bajar el resto del `pnpm audit`.

## Comportamiento

### Política de contenido

Todo sale del propio sitio salvo lo de esta tabla. Sin comodines ni `'unsafe-eval'`, y el sitio no
se puede mostrar dentro de un marco.

| Permiso                                  | Quién lo necesita                                                |
| ---------------------------------------- | ---------------------------------------------------------------- |
| `script-src 'sha256-…'`                  | El script de `index.html` que aplica el tema                     |
| `style-src 'unsafe-inline'`              | `sonner` y los diálogos y menús de Radix, que insertan `<style>` |
| `connect-src` del proyecto de Supabase   | Sesión y datos (la app no usa Realtime)                          |
| `connect-src https://api.binance.com`    | Precio de bitcoin (spec 010)                                     |
| `connect-src https://dolarapi.com`       | Dólar MEP (spec 009)                                             |
| `worker-src` y `manifest-src` del propio | El service worker y la app instalable                            |

`'unsafe-inline'` es solo para estilos. Con `style-src 'self'` Chrome bloqueó el `<style>` que
`sonner` inserta al cargar (`__insertCSS`) y el de `react-style-singleton` al abrir un diálogo o
menú (bloqueo de scroll). Un hash no alcanza: el segundo cambia con el ancho de la barra de scroll.

No hace falta `data:` en `img-src` ni en `font-src`: la compilación no incrusta imágenes ni fuentes.
El único `data:image` del código es el QR de MFA del SDK de Supabase, que la app no usa; si algún día
se usa, hay que sumar `data:` a `img-src`.

zod prueba si puede usar `new Function`; `src/lib/zod-config.ts` lo desactiva (`jitless`) antes de que
se cree cualquier esquema.

Si cambia el script del tema, hay que actualizar su hash (hay un test que lo exige). Si se agrega un
servicio externo, se agrega a `connect-src`.

`Permissions-Policy` apaga las funciones del navegador que la app no usa: cámara, micrófono,
ubicación, pagos, USB, puertos serie, HID, MIDI, sensores y captura de pantalla. `bluetooth` y
`browsing-topics` quedaron afuera porque Chromium en Linux las informa como desconocidas.

### Pantalla de error

- Título "Algo salió mal", botón **Reintentar** (recarga la página) y enlace **Ir al inicio**
  (navegación completa a `/`).
- No muestra el mensaje, la traza ni el código del error.
- No borra ni guarda datos: solo recarga o navega. Por eso puede decir "Tus datos guardados no se
  modificaron".
- Al aparecer, el foco queda en el título.

### Fragmento que ya no existe

Después de un deploy, una pestaña abierta puede pedir un fragmento viejo. La app recarga sola **una
vez**. No recarga si ya lo hizo en los últimos 60 segundos, si no hay `sessionStorage` o si no hay
conexión: en esos casos muestra la pantalla de error. La recarga deja en la pantalla que se quería
abrir. Si el fragmento que falta es el que programa un fijo desde el diálogo de movimiento, la recarga
descarta lo escrito en el formulario (no había nada guardado todavía).

## Criterios de aceptación

- [x] La app compilada se usa entera sin ninguna violación de la CSP en la consola.
- [x] Un script inyectado y un pedido a un origen no permitido quedan bloqueados.
- [x] Un test falla si el script del tema y su hash no coinciden, o si la política se afloja.
- [x] Un error al dibujar una ruta muestra la pantalla de error sin detalles técnicos.
- [x] Un fragmento faltante recarga una sola vez y después muestra la pantalla de error.
- [x] `react-router` y `zod` quedan en una sola versión cada uno.

## Casos borde

- Sin conexión o con `sessionStorage` bloqueado no hay recarga automática.
- Un error que no es de carga de código nunca recarga.
- La pantalla no cubre fallos de los proveedores que envuelven al router (tema, sesión, avisos) ni
  errores al arrancar, como una variable de entorno faltante.

## Tareas

- [x] Spec
- [x] Dependencias
- [x] CSP y `Permissions-Policy`
- [x] Pantalla de error y recarga por fragmento viejo
- [x] Verificación en navegador

## Decisiones y notas

- `vite:preloadError` llega antes de que el router cambie de dirección: recargar en el momento dejaba
  en la pantalla anterior (se vio en el navegador). La recarga espera una tarea.
- La spec 020 está reservada por otra rama.
- `shadcn` sigue en `dependencies` de la web: `src/index.css` importa `shadcn/tailwind.css`. Solo se
  usa al compilar, pero moverlo a `devDependencies` queda fuera de este cambio. Por estar ahí,
  `pnpm audit --prod` cuenta también las dependencias de su CLI, que no llegan al navegador.
- `zod` queda en 4.6.7 para todo lo que declara zod 4. Sigue instalado zod 3.25.76 porque lo piden
  dependencias de terceros (CLI de Expo y de shadcn).
- `pnpm audit --prod`: de 75 avisos (24 altos, 1 crítico) a 72 (21 altos, 1 crítico). Salieron los de
  `react-router` y el `zod` de nuestros paquetes. Los que quedan vienen de `expo`,
  `react-native-svg` y `shadcn`.
- Verificado con la compilación de producción en Chromium sin ventana, servida con los headers de
  `vercel.json` contra Supabase local. No se probó en Vercel, ni en Firefox, Safari o un teléfono real.
