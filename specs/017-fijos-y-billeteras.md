# 017 — Fijos y pagos en Android

Desde Nuevo movimiento se puede programar un ingreso o gasto mensual desde hoy o una fecha futura. Cada regla conserva el día original, la moneda de la cuenta y el importe en centavos. En meses cortos se usa el último día. Supabase ejecuta los vencimientos con hora argentina. Cancelar conserva el historial. Archivar una cuenta o categoría suspende los vencimientos mientras esté archivada.

En Android, con consentimiento, las notificaciones de Galicia y Mercado Pago que parecen pagos realizados generan propuestas locales. El usuario revisa monto, cuenta, fecha y categoría. Guardar crea un movimiento ordinario. Descartar no altera el saldo. No se procesan credenciales, no se envían notificaciones al servidor ni se inicia un pago.

Inicio conserva los colores y el selector de moneda. Los datos de sesión y las propuestas se separan por usuario. Probar alta, cancelación, cambio de usuario, fechas cortas, reintentos, notificaciones ambiguas y dispositivos sin el módulo.
