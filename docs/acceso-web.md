# Chanchito para invitados

La web está en [chanchito-agus.vercel.app](https://chanchito-agus.vercel.app). Cada persona usa su propio email y contraseña. El registro público está desactivado.

## Invitar a una persona

Desde una terminal privada, en la raíz de este proyecto y con la sesión de administrador de Supabase activa, ejecutá el comando con el email de la persona.

```sh
node supabase/acceso.mjs invitar amigo@example.com
```

El comando crea la invitación y muestra un enlace de un solo uso. Compartilo en privado con el destinatario. Cualquiera que tenga ese enlace podría activar la cuenta. No lo pegues en un ticket ni en un chat grupal. Si la persona ya tiene una cuenta, usá la opción de recuperación.

El administrador necesita el proyecto vinculado mediante Supabase CLI. El comando obtiene la clave administrativa en memoria para esta operación. Nunca la copies a las variables `VITE_*` ni al frontend.

## Primer ingreso

1. Abrí el enlace y elegí una contraseña de al menos diez caracteres.
2. En Inicio, creá tu primera cuenta. Si dejás el saldo vacío, arranca en cero.
3. Cargá las categorías sugeridas o elegí las tuyas. En **Calendario y fijos** podés programar ingresos y gastos mensuales.

## Recuperación

En **¿Olvidaste tu contraseña?** se puede solicitar el enlace por email. Para enviar a personas externas hace falta configurar [SMTP en Supabase](https://supabase.com/docs/guides/auth/auth-smtp). Si el correo no llega, el administrador puede generar un enlace privado tras confirmar la identidad de la persona.

```sh
node supabase/acceso.mjs recuperar amigo@example.com
```

## Instalar

En Android, abrí la web en Chrome y buscá **Instalar aplicación** o **Agregar a la pantalla principal** en el menú. En iPhone, usá **Compartir → Agregar a inicio** desde Safari. Para ver o guardar datos hace falta conexión.

## Publicar cambios

Con las dependencias instaladas y `apps/web/.env.local` configurado, ejecutá `bash scripts/publicar-web.sh` desde la raíz. El script compila la aplicación y publica la carpeta estática en el proyecto de Vercel. Los cambios de base de datos se aplican por separado. Mantené la URL del sitio y la ruta `/clave` en la configuración de Supabase Auth si cambiás el dominio. Actualizá también el origen en `supabase/acceso.mjs`.
