import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createChunkReload, isChunkLoadError, watchChunkErrors } from './chunk-reload'

const setup = (time = 1_000_000) => {
  const reload = vi.fn()
  const clock = { time }
  const create = () => createChunkReload({ reload, now: () => clock.time })
  return { reload, clock, create }
}

beforeEach(() => sessionStorage.clear())
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('isChunkLoadError', () => {
  it.each([
    'Failed to fetch dynamically imported module: https://x/assets/a.js',
    'error loading dynamically imported module: https://x/assets/a.js',
    'Importing a module script failed.',
    "'text/html' is not a valid JavaScript MIME type.",
    'Unable to preload CSS for /assets/a.css',
  ])('recognizes %s', (message) => {
    expect(isChunkLoadError(new TypeError(message))).toBe(true)
  })

  it('ignores other errors', () => {
    expect(isChunkLoadError(new TypeError('x is not a function'))).toBe(false)
    expect(isChunkLoadError('Importing a module script failed.')).toBe(false)
  })
})

describe('chunk reload', () => {
  it('reloads once, even when two signals report the same failure', () => {
    const { reload, create } = setup()
    const reloader = create()

    expect(reloader.tryReload()).toBe(true)
    expect(reloader.tryReload()).toBe(true)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('does not reload again right after reloading, and does a minute later', () => {
    const { reload, clock, create } = setup()
    create().tryReload()

    clock.time += 59_000
    expect(create().tryReload()).toBe(false)
    expect(reload).toHaveBeenCalledTimes(1)

    clock.time += 1_000
    expect(create().tryReload()).toBe(true)
    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('does not reload without a connection', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const { reload, create } = setup()

    expect(create().tryReload()).toBe(false)
    expect(reload).not.toHaveBeenCalled()
  })

  it.each(['getItem', 'setItem'] as const)('does not reload when %s fails', (method) => {
    vi.spyOn(Storage.prototype, method).mockImplementation(() => {
      throw new Error('blocked')
    })
    const { reload, create } = setup()

    expect(create().tryReload()).toBe(false)
    expect(reload).not.toHaveBeenCalled()
  })

  it('reloads after the preload errors Vite reports, until it stops watching', () => {
    vi.useFakeTimers()
    const { reload, create } = setup()
    const stop = watchChunkErrors(create())

    window.dispatchEvent(new Event('vite:preloadError'))
    // Not at once: the router still has to move to the screen that failed.
    expect(reload).not.toHaveBeenCalled()
    vi.runAllTimers()
    expect(reload).toHaveBeenCalledTimes(1)

    stop()
    sessionStorage.clear()
    window.dispatchEvent(new Event('vite:preloadError'))
    vi.runAllTimers()
    expect(reload).toHaveBeenCalledTimes(1)
  })
})
