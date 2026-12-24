# 023 — Mejoras de uso en la web

**Estado:** hecha

## Objetivo

Que la web no muestre cifras incompletas como definitivas, que los avisos no dependan solo del color y que una falla de carga se pueda reintentar sin perder lo escrito.

## Alcance

- Inicio: "Te queda" solo con ahorros e inversiones cargados.
- Calendario: un ícono marca los días con saldo negativo.
- Diálogo de movimiento (nuevo, fijo y editar): reintentar y avisos sin cerrar el formulario.
- Cuentas: estado claro mientras se calculan los saldos y edición deshabilitada hasta tenerlos.

### Fuera de alcance

- Datos parciales en Movimientos, cotización en metas y Android.
- Cambiar la etiqueta de estado del mes y las reglas del estado en `core`.

## Comportamiento

Ahorros o inversiones "tienen datos" cuando llegaron alguna vez, aunque la última actualización haya fallado.

- **Inicio.** Con las dos fuentes, igual que antes. Si una falló sin datos: "Resultado del mes" con el neto, un aviso con lo que no se descuenta y "Reintentar" (solo lo que falló). Si ninguna falló y falta alguna: "Calculando lo que te queda…" en lugar del importe. El aviso nombra lo que falló y aclara que el resultado no descuenta ahorros ni inversiones. Mientras falta alguna de las dos, el saludo de un mes bueno no lleva importes: "Este mes entró más de lo que salió." (o "lo mismo que salió" si el neto es cero).
- **Calendario.** Los días con saldo negativo muestran un triángulo de advertencia en lugar del punto; la leyenda usa el mismo ícono.
- **Diálogo de movimiento.** Sin cuentas o categorías por una falla: mensaje y "Reintentar". Si falla una actualización, el formulario sigue con lo escrito y avisa arriba. Una vez mostrado, no se desmonta hasta cerrar el diálogo.
- **Cuentas.** Sin saldos: "Calculando saldos…" y marcadores; si falla, "No disponible" y "Reintentar". Los botones de editar quedan deshabilitados hasta tener los saldos.

## Criterios de aceptación

- [x] Dado que ahorros o inversiones no llegaron, cuando se mira Inicio, entonces no hay ningún importe bajo "Te queda".
- [x] Dado que falta alguna de las dos fuentes, cuando se mira Inicio, entonces ningún texto dice cuánto sobra.
- [x] Dado que fallaron sin datos, cuando se toca "Reintentar", entonces se vuelve a pedir solo lo que falló.
- [x] Dado un día con saldo negativo, cuando se mira el calendario, entonces se distingue sin color (contraste del ícono de al menos 3:1) y se anuncia una sola vez.
- [x] Dado un formulario de movimiento a medio escribir, cuando falla o se repite una carga, entonces lo escrito se conserva y "Reintentar" no guarda nada.
- [x] Dado que los saldos no llegaron, cuando se toca una cuenta, entonces no se abre nada, ni en ese momento ni después.

## Tareas

- [x] "Te queda" sin importes incompletos
- [x] Ícono en los días en negativo
- [x] Reintentar en el diálogo de movimiento
- [x] Estado de carga de los saldos en Cuentas

## Decisiones y notas

- Tras la revisión del PR, el saludo dejó de mostrar importes mientras falta una fuente: decía "te sobran" con un criterio distinto al del panel. La etiqueta "Vas bien" no cambia porque depende del neto.
- Con una sola fuente caída, "Resultado del mes" sigue siendo el neto (no descuenta ninguna de las dos) y el aviso lo dice.
- El ícono del calendario usa el color del texto de la celda: contraste mínimo medido 5,74:1 (claro, turquesa, seleccionado).
