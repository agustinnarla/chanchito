# 021 — Diagnóstico de pagos en Android

**Estado** En curso. Etapas 1 y 2 de la lectura de pagos.

## Objetivo y alcance

Distinguir falta de activación, permiso, conexión y avisos descartados de Galicia y Mercado Pago. Recuperar avisos visibles al reconectar. Cada propuesta requiere revisión manual. Sin cambios de base, nuevas fuentes, comparación entre apps, retención de 24 horas ni aviso en Inicio. Las pantallas y el manejo de sesión en JS se entregan por separado.

## Contrato y estados

`read(user)`, `enable(user)` y `dismiss(user, id)` conservan sus firmas. `diagnostics?(user)` es sincrónico y opcional para instalaciones anteriores. Devuelve los datos de [PaymentDiagnostics](../apps/mobile/src/features/planner/wallet.ts).

- `connection` refleja el servicio del proceso. Comienza en `unknown`, pasa a `connected` con el callback de conexión y a `disconnected` al perderla o destruir el servicio. Android gestiona la reconexión. La desconexión sigue visible hasta que llegue un nuevo `onListenerConnected` o se reinicie el proceso.
- `sources` siempre contiene Galicia y Mercado Pago. Cada fila tiene `source`, `lastNoticeAt` (hora de publicación Unix en ms) y `lastOutcome`. Los dos últimos son nulos sin datos o para otro usuario.
- En orden, una fuente admitida puede producir `group_summary` (resumen), `no_text` (sin contenido), `not_confirmed` (sin frase confirmatoria), `excluded` (regla de exclusión), `multiple_amounts` (varios importes reconocidos), `no_amount` (ninguno válido), `repeated` (ya procesado) o `accepted` (propuesta). Un replay con igual hora conserva el primer resultado. Los demás paquetes se ignoran antes de leer contenido.
- Se prioriza el cuerpo expandido, con el mismo límite conjunto de 1024 caracteres y las mismas reglas de pesos y comercio de la 017. El final «Débito» del caso sintético es supuesto porque la muestra estaba truncada.

| Condición en orden             | Estado de pantalla esperado               |
| ------------------------------ | ----------------------------------------- |
| Lectura inactiva               | Activar lectura de pagos                  |
| Activa sin permiso             | Abrir ajustes de Android                  |
| Permiso y conexión desconocida | Esperando conexión                        |
| Permiso y conexión perdida     | Servicio desconectado, esperando conexión |
| Permiso y servicio conectado   | Lectura conectada                         |
| Error de consulta              | Permitir reintentar                       |

Ante un módulo anterior, evitar inferir la conexión del permiso. Mantener los pendientes disponibles para revisión. Actualizar al volver al primer plano y cambiar sesión. Si falla el descarte tras guardar, cerrar el formulario y advertir. Una sesión inicial indeterminada por falta de red no equivale a cerrar sesión.

## Persistencia y límites

- La bandeja privada mantiene hasta 100 propuestas o marcas de descarte. Al guardar o descartar, `dismiss` deja solo la hora bajo un identificador opaco. El almacén de diagnóstico contiene exclusivamente un identificador aleatorio de activación y hora/resultado por fuente. Nunca se persisten ni registran el título o el cuerpo. Solo la propuesta puede incluir importe y comercio extraído.
- Se genera una nueva activación al habilitar tras desactivar o cambiar de usuario. Se borra el estado anterior bajo el mismo bloqueo y se verifica la activación al escribir. Repetir la habilitación del mismo usuario conserva el corte. En una instalación anterior se conservan los pendientes y se toma el primer acceso como corte porque falta la fecha original.
- Una pasada por conexión, solo si hay activación. Se exige `postTime` estrictamente posterior al corte tanto en vivo como al recuperar. Un aviso retirado durante la desconexión no es recuperable.
- Dos claves distintas admiten compras iguales. Mientras el primer aviso sigue visible, una segunda compra por el mismo importe con la misma clave se clasifica como `repeated`, aunque cambie la hora. Puede omitirse una compra legítima. Lo mismo ocurre si se pierde la retirada y no se observa la ausencia del aviso.
- Cuando Android informa la retirada o se detecta la ausencia al reconectar, se elimina la huella de la clave activa. Si la app vuelve a publicar un aviso ya guardado con otra hora, puede volver a proponerse incluso con la misma clave e importe. También puede ocurrir si cambia la clave o se borra la sesión. Por eso se mantiene la revisión manual.

## Criterios y verificación

- [x] Pruebas JVM de ambos emisores, motivos, corte, sesión, migración, reconexión, carreras, relectura, descarte y compras iguales. JUnit falló con una expectativa deliberadamente incorrecta antes del refactor. Se restauró y pasó la suite.
- [x] Expo genera el directorio Android ignorado mediante `expo prebuild --platform android --no-install`. Autolinking detecta `:wallet`. CI usa JDK 17, `:wallet:testDebugUnitTest` y exige al menos una prueba en cada informe de `PaymentInboxTest` y `PaymentParserTest`. pgTAP corre con `supabase test db --local` en la instancia efímera del job de base.
- [ ] Validar en dispositivo con avisos sintéticos, sin almacenar capturas ni contenido. Probar permiso ausente, concedido y servicio desconectado, reinicio, regreso desde segundo plano, aviso expandido, actualización de hora, guardado y descarte seguidos de reconexión. Verificar que al cambiar de usuario o desactivar no quede información del anterior. Comprobar bloqueo de capturas al volver al primer plano.
- [ ] Validar integración con pantallas, TalkBack, texto grande y revisión manual. Confirmar que un error tras guardar no permite guardar dos veces.

## Reconexión y Xiaomi

Android decide cuándo volver a conectar el servicio. La app espera el callback antes de consultar avisos activos. No alterna el componente ni el permiso. Si muere el proceso puede faltar el callback de desconexión.

En AOSP Android 14, [NotificationListenerService.onDestroy](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/android14-release/core/java/android/service/notification/NotificationListenerService.java#1274) llama a `onListenerDisconnected`. El módulo libera el token antes de delegar en Android y tolera el segundo aviso. Se quitó `requestRebind` porque [NotificationManagerService](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/android14-release/services/core/java/com/android/server/notification/NotificationManagerService.java#4601) pide habilitar el componente y [ManagedServices](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/android14-release/services/core/java/com/android/server/notification/ManagedServices.java#1115) ignora la petición si ya figura habilitado. Este módulo no llama a `requestUnbind`.

[Xiaomi documenta el inicio automático para el 14T](https://www.mi.com/uk/support/faq/details/KA-507608/) en Ajustes → Apps → Permisos. No confirma que resuelva desconexiones del lector. Falta identificar modelo, Android, MIUI o HyperOS y origen de instalación. En equipo de prueba comparar reinicio y reposo con y sin inicio automático, registrando solo estado y resultado. No apagar un permiso activo como diagnóstico. [Google explica las restricciones de ajustes](https://support.google.com/android/answer/12623953) que pueden afectar una instalación manual. No se ensayó en teléfono ni emulador.
