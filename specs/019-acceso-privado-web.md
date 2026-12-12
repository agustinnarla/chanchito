# 019 — Acceso privado y publicación web

**Estado** en curso

## Objetivo y plan

Compartir la web con personas invitadas. Cada una accede con su cuenta y carga sus propios datos.

- Separar la caché y desmontar las vistas privadas al cambiar la identidad. Probar con dos usuarios.
- Mantener cerrado el registro público. Permitir al administrador generar enlaces personales de invitación o recuperación desde su terminal. No incluir secretos administrativos en Vite ni en Vercel.
- Permitir solicitar recuperación por correo y definir una contraseña desde un enlace válido. Evitar que un enlace vencido cambie la contraseña de otra sesión abierta.
- Guiar la creación de la primera cuenta y categorías. Mostrar la guía únicamente cuando falte algún paso.
- Instalar desde el navegador con un manifiesto, iconos y una pantalla sin conexión. No guardar respuestas de Supabase en el service worker.
- Publicar el build estático en Vercel con rutas directas. Probar el ingreso, el cambio de sesión, las rutas y las políticas de datos antes de compartir la URL.
