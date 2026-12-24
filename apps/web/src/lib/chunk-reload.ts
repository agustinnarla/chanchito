// After a deploy, an open tab may ask for a chunk that no longer exists: Vercel answers with
// index.html and the import fails. Reloading gets the new build (spec 022).

const KEY = 'chanchito:reloaded-at'
/** A second failure within this time is not an old build: reloading again would loop. */
const WAIT_MS = 60_000

/** Chrome, Firefox and Safari's messages for a failed import(), and Vite's for a missing CSS. */
const CHUNK_ERRORS =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|is not a valid JavaScript MIME type|Unable to preload CSS/i

export const isChunkLoadError = (error: unknown): boolean =>
  error instanceof Error && CHUNK_ERRORS.test(error.message)

export type ChunkReload = ReturnType<typeof createChunkReload>

export function createChunkReload({
  reload = () => window.location.reload(),
  now = Date.now,
}: { reload?: () => void; now?: () => number } = {}) {
  let reloading = false
  return {
    reload,
    isReloading: () => reloading,
    /** Reloads once. False when it must not: offline, already tried or no sessionStorage. */
    tryReload(): boolean {
      // Vite's event and the route's error report the same failure: one reload.
      if (reloading) return true
      if (!navigator.onLine) return false
      try {
        const last = sessionStorage.getItem(KEY)
        if (last !== null && now() - Number(last) < WAIT_MS) return false
        sessionStorage.setItem(KEY, String(now()))
      } catch {
        // Without a mark there is no way to tell a loop apart.
        return false
      }
      reloading = true
      reload()
      return true
    },
  }
}

export const chunkReload = createChunkReload()

/**
 * Vite reports failed imports here, including those no route is waiting for. It does so before the
 * router moves to the screen that failed, so the reload waits a task: it then loads that screen.
 */
export function watchChunkErrors(reloader: ChunkReload): () => void {
  const onError = () => setTimeout(() => reloader.tryReload())
  window.addEventListener('vite:preloadError', onError)
  return () => window.removeEventListener('vite:preloadError', onError)
}
