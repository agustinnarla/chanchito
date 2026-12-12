/* global self */
// No financial data, credentials or API responses in Cache Storage.
self.addEventListener('fetch', (event) => {
  const { request } = event
  if (
    request.mode !== 'navigate' ||
    request.method !== 'GET' ||
    new URL(request.url).origin !== self.location.origin
  )
    return
  event.respondWith(
    fetch(request).catch(
      () =>
        new Response(
          '<!doctype html><html lang="es-AR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Chanchito</title><main style="font:18px system-ui;padding:10%;color:#153722"><h1>Chanchito</h1><p>Estás sin conexión. Volvé a cargar la página cuando tengas internet.</p><a href="">Reintentar</a></main></html>',
          {
            status: 503,
            headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
          },
        ),
    ),
  )
})
