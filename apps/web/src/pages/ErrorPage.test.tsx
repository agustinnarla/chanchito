import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createChunkReload } from '@/lib/chunk-reload'
import { ErrorPage } from './ErrorPage'

const CHUNK_MESSAGE = 'Failed to fetch dynamically imported module: /assets/Planner-old.js'

function Broken(): never {
  throw new Error('secret detail 42')
}

/** A route that fails, under the error page, in StrictMode like the app. */
function renderFailing(route: 'render' | 'chunk' | 'other-load', reload = vi.fn()) {
  const reloader = createChunkReload({ reload })
  const router = createMemoryRouter(
    [
      {
        errorElement: <ErrorPage reloader={reloader} />,
        children: [
          route === 'render'
            ? { path: '/', element: <Broken /> }
            : {
                path: '/',
                lazy: () =>
                  Promise.reject(
                    new TypeError(route === 'chunk' ? CHUNK_MESSAGE : 'secret detail 42'),
                  ),
              },
        ],
      },
    ],
    { initialEntries: ['/'] },
  )
  render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  )
  return { reload }
}

const title = () => screen.findByRole('heading', { level: 1, name: 'Algo salió mal' })

beforeEach(() => {
  sessionStorage.clear()
  // React and the router log the errors these tests cause.
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

describe('ErrorPage', () => {
  it('replaces a screen that fails to render, without technical details', async () => {
    const { reload } = renderFailing('render')

    expect(await title()).toHaveFocus()
    expect(screen.getByRole('main')).toHaveTextContent(
      'No pudimos mostrar esta pantalla. Tus datos guardados no se modificaron.',
    )
    expect(document.body).not.toHaveTextContent('secret detail')
    expect(screen.getByRole('link', { name: 'Ir al inicio' })).toHaveAttribute('href', '/')
    expect(reload).not.toHaveBeenCalled()
  })

  it('reloads the page to try again', async () => {
    const { reload } = renderFailing('render')
    await title()

    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))

    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('reloads once when a chunk is missing, without showing the error', async () => {
    const { reload } = renderFailing('chunk')

    expect(await screen.findByText('Cargando…')).toBeInTheDocument()
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('shows the error when the chunk is still missing after reloading', async () => {
    sessionStorage.setItem('chanchito:reloaded-at', String(Date.now()))
    const { reload } = renderFailing('chunk')

    expect(await title()).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent('assets')
    expect(reload).not.toHaveBeenCalled()
  })

  it('does not reload for another loading error', async () => {
    const { reload } = renderFailing('other-load')

    expect(await title()).toBeInTheDocument()
    expect(reload).not.toHaveBeenCalled()
  })
})
