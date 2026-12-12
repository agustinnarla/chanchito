# 018 — Calendario, revisión de pagos y mensajes de Chanchito

**Estado** en curso

## Objetivo

Anticipar faltantes por cuenta y facilitar el registro desde Android. En la web, aprovechar los presupuestos y las metas para personalizar Inicio.

## Plan y criterios de aceptación

- Probar primero en core la agenda mensual, el cálculo diario y las sugerencias. Reutilizar los saldos y las reglas de 017. Mantener monedas separadas y recuperar el día original después de febrero.
- Mostrar en Android movimientos, transferencias y fijos pendientes con saldo por cuenta al cierre de cada fecha. Avisar si queda negativo.
- Proponer categoría por comercio, advertir coincidencias y sugerir fijos ante pagos mensuales repetidos. Revisar siempre antes de guardar. No iniciar transferencias ni guardar textos completos de notificaciones.
- Dar pistas basadas en datos reales y ofrecer en Android un widget con acceso a Nuevo movimiento. Mostrar el estimado en pesos solo por elección del usuario y borrarlo al cerrar sesión.
- Verificar con tests de dominio, pantallas y parser. En dispositivo, agregar el widget, abrir el formulario, comprobar ocultación y cambio de usuario.

## Criterio del estimado

Dividir el menor saldo conjunto en pesos desde hoy hasta fin de mes por los días restantes, incluyendo hoy. Considerar movimientos, transferencias y fijos. Las metas y compras de BTC todavía no están vinculadas a cuentas. El widget indica la fecha de la última actualización desde la app.

## Web

- Acceso desde Inicio y el menú a /calendario. Mostrar los próximos doce meses con detalle por día, saldos y advertencias.
- Listar gastos e ingresos fijos, programarlos desde el calendario o Nuevo movimiento y pedir confirmación al cancelar. Compartir las reglas de Android y conservar el historial.
