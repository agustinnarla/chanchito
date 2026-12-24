import { useEffect, useRef, useState } from 'react'
import { useRouteError } from 'react-router'
import { Panel } from '@/components/Panel'
import { Button } from '@/components/ui/button'
import { chunkReload, isChunkLoadError, type ChunkReload } from '@/lib/chunk-reload'

/**
 * What a route shows when it fails to render or load (spec 022). It never shows the error itself,
 * and only reloads or leaves: nothing saved is touched.
 */
export function ErrorPage({ reloader = chunkReload }: { reloader?: ChunkReload }) {
  const error = useRouteError()
  // A missing chunk reloads once before giving up.
  const [reloading] = useState(
    () => reloader.isReloading() || (isChunkLoadError(error) && reloader.tryReload()),
  )
  const title = useRef<HTMLHeadingElement>(null)

  useEffect(() => title.current?.focus(), [])

  if (reloading) return <p className="p-6 text-muted-foreground">Cargando…</p>

  return (
    <main className="flex min-h-svh items-center justify-center p-4">
      <Panel className="w-full max-w-md space-y-4">
        <h1 ref={title} tabIndex={-1} className="text-xl font-semibold">
          Algo salió mal
        </h1>
        <p className="text-muted-foreground">
          No pudimos mostrar esta pantalla. Tus datos guardados no se modificaron.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => reloader.reload()}>Reintentar</Button>
          {/* A plain link: a full load leaves the broken state behind. */}
          <Button asChild variant="outline">
            <a href="/">Ir al inicio</a>
          </Button>
        </div>
      </Panel>
    </main>
  )
}
