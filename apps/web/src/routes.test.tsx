import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { renderApp } from '@/test/render-app'

vi.mock('@/lib/supabase', async () => ({
  supabase: { auth: (await import('@/test/fake-supabase-auth')).createFakeSupabaseAuth() },
}))
const broken = () => {
  throw new Error('boom')
}
vi.mock('@/pages/LoginPage', () => ({ LoginPage: () => broken() }))
vi.mock('@/pages/PasswordPage', () => ({ PasswordPage: () => broken() }))

describe('routes', () => {
  it.each(['/login', '/recuperar', '/clave'])(
    'shows the error page when %s fails',
    async (path) => {
      vi.spyOn(console, 'error').mockImplementation(() => {})

      renderApp(path)

      expect(await screen.findByRole('heading', { name: 'Algo salió mal' })).toBeInTheDocument()
    },
  )
})
