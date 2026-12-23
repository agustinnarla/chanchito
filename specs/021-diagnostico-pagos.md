# 021 — Diagnóstico de pagos en Android

**Estado** En curso. Etapas 1 y 2 de la lectura de pagos.

## Objetivo y alcance

Distinguir falta de activación, permiso, conexión y avisos descartados de Galicia y Mercado Pago. Recuperar avisos visibles al reconectar. Cada propuesta requiere revisión manual. Sin cambios de base, nuevas fuentes, comparación entre apps, retención de 24 horas ni aviso en Inicio. Incluye las pantallas y el manejo de sesión en JS.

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

Sin el módulo nativo se pide la versión de Android que lo tiene. Con un módulo anterior, sin `diagnostics`, la pantalla dice que no puede confirmar la conexión: no la infiere del permiso.

## Pantallas

En «Fijos y pagos» ([PaymentReader](../apps/mobile/src/features/planner/PaymentReader.tsx)):

- Los pendientes se pueden revisar y descartar con la lectura activa, en cualquier estado, incluso sin permiso. Cada tarjeta muestra fuente, fecha, hora y el comercio si existe, con un nombre accesible propio.
- La bandeja vacía solo dice que no hay pendientes si está conectada. Si no, advierte que pueden faltar pagos.
- Sin permiso se explica cómo habilitar los ajustes restringidos. Con conexión desconocida o perdida se ofrece volver a consultar y se menciona el inicio automático de Xiaomi, sin prometer que lo resuelva.
- El diagnóstico por app está plegado al final, con la fecha y hora del último aviso y su resultado.
- Se vuelve a leer al enfocar, al volver a primer plano, al cambiar de usuario y después de cada acción. Los errores se informan sin romper la pantalla.

Al revisar un pago, si la bandeja no se puede leer se ofrece reintentar; un formulario ya abierto no se pierde. Si falla el descarte después de guardar, el formulario se cierra, avisa que hay que descartar el aviso desde «Fijos y pagos» y no permite guardar otra vez. Si falla el guardado, el formulario y el aviso se conservan.

## Guardar y salir

- Un formulario envía un solo guardado a la vez, aunque se toque dos veces antes de redibujar; solo una falla permite reintentar. Vale para movimientos nuevos, fijos y ediciones.
- Con un guardado en curso, Cerrar y Atrás preguntan «Todavía se está guardando», con «Esperar» y «Salir igual»: la salida nunca queda bloqueada.
- Si se sale, el resultado se atiende igual: al guardar se descarta el aviso y se informa; si falla, se avisa que no se pudo guardar y el aviso sigue pendiente. No se navega otra vez.
- Mientras un aviso se guarda, su tarjeta muestra «Guardando…» sin permitir revisarlo ni descartarlo, y abrirlo desde otra pantalla muestra «Este pago se está guardando.». El [registro](../apps/mobile/src/features/planner/saving-payments.ts) es por usuario y aviso y vive solo en memoria: si Android cierra la app con un guardado en curso, se pierde y el aviso puede quedar pendiente aunque el movimiento se haya creado.
- El error de una acción de la lectura se limpia al volver a la app o a la pantalla.

## Sesión

El lector se borra para todos solo con el evento `SIGNED_OUT`, y para otro usuario cuando llega su sesión. Una sesión nula al arrancar (`INITIAL_SESSION` o `getSession()`, por ejemplo sin red) no lo borra. En `@supabase/auth-js` 2.117.3, un refresco que falla por red conserva la sesión guardada y no emite `SIGNED_OUT`; un vencimiento definitivo sí lo emite. Si `getSession()` falla, la app termina de cargar sin sesión, y una falla del lector no impide actualizar la sesión.

Si `SIGNED_OUT` se emite antes de que `AuthProvider` se suscriba, los avisos quedan guardados sin mostrarse hasta el próximo ingreso. Si entra otro usuario, se borran.

## Persistencia y límites

- La bandeja privada mantiene hasta 100 propuestas o marcas de descarte. Al guardar o descartar, `dismiss` deja solo la hora bajo un identificador opaco. El almacén de diagnóstico contiene exclusivamente un identificador aleatorio de activación y hora/resultado por fuente. Nunca se persisten ni registran el título o el cuerpo. Solo la propuesta puede incluir importe y comercio extraído.
- Se genera una nueva activación al habilitar tras desactivar o cambiar de usuario. Se borra el estado anterior bajo el mismo bloqueo y se verifica la activación al escribir. Repetir la habilitación del mismo usuario conserva el corte. En una instalación anterior se conservan los pendientes y se toma el primer acceso como corte porque falta la fecha original.
- Una pasada por conexión, solo si hay activación. Se exige `postTime` estrictamente posterior al corte tanto en vivo como al recuperar. Un aviso retirado durante la desconexión no es recuperable.
- Dos claves distintas admiten compras iguales. Mientras el primer aviso sigue visible, una segunda compra por el mismo importe con la misma clave se clasifica como `repeated`, aunque cambie la hora. Puede omitirse una compra legítima. Lo mismo ocurre si se pierde la retirada y no se observa la ausencia del aviso.
- Cuando Android informa la retirada o se detecta la ausencia al reconectar, se elimina la huella de la clave activa. Si la app vuelve a publicar un aviso ya guardado con otra hora, puede volver a proponerse incluso con la misma clave e importe. También puede ocurrir si cambia la clave o se borra la sesión. Por eso se mantiene la revisión manual.

## Criterios y verificación

- [x] Pruebas JVM de ambos emisores, motivos, corte, sesión, migración, reconexión, carreras, relectura, descarte y compras iguales. JUnit falló con una expectativa deliberadamente incorrecta antes del refactor. Se restauró y pasó la suite.
- [x] Expo genera el directorio Android ignorado mediante `expo prebuild --platform android --no-install`. Autolinking detecta `:wallet`. CI usa JDK 17, `:wallet:testDebugUnitTest` y exige al menos una prueba en cada informe de `PaymentInboxTest` y `PaymentParserTest`. pgTAP corre con `supabase test db --local` en la instancia efímera del job de base.
- [x] Pruebas Jest de la sesión, el guardado y cada estado, error y resultado de las pantallas, con datos sintéticos.
- [ ] Validar en dispositivo con avisos sintéticos, sin almacenar capturas ni contenido. Probar permiso ausente, concedido y servicio desconectado, reinicio, regreso desde segundo plano, aviso expandido, actualización de hora, guardado y descarte seguidos de reconexión. Verificar que al cambiar de usuario o desactivar no quede información del anterior. Comprobar bloqueo de capturas al volver al primer plano.
- [ ] Validar integración con pantallas, TalkBack, texto grande y revisión manual. Confirmar que un error tras guardar no permite guardar dos veces.

## Reconexión y Xiaomi

Android decide cuándo volver a conectar el servicio. La app espera el callback antes de consultar avisos activos. No alterna el componente ni el permiso. Si muere el proceso puede faltar el callback de desconexión.

En AOSP Android 14, [NotificationListenerService.onDestroy](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/android14-release/core/java/android/service/notification/NotificationListenerService.java#1274) llama a `onListenerDisconnected`. El módulo libera el token antes de delegar en Android y tolera el segundo aviso. Se quitó `requestRebind` porque [NotificationManagerService](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/android14-release/services/core/java/com/android/server/notification/NotificationManagerService.java#4601) pide habilitar el componente y [ManagedServices](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/android14-release/services/core/java/com/android/server/notification/ManagedServices.java#1115) ignora la petición si ya figura habilitado. Este módulo no llama a `requestUnbind`.

[Xiaomi documenta el inicio automático para el 14T](https://www.mi.com/uk/support/faq/details/KA-507608/) en Ajustes → Apps → Permisos. No confirma que resuelva desconexiones del lector. Falta identificar modelo, Android, MIUI o HyperOS y origen de instalación. En equipo de prueba comparar reinicio y reposo con y sin inicio automático, registrando solo estado y resultado. No apagar un permiso activo como diagnóstico. [Google explica las restricciones de ajustes](https://support.google.com/android/answer/12623953) que pueden afectar una instalación manual. No se ensayó en teléfono ni emulador.
