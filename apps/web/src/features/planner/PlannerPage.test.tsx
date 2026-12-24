import { screen, within, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { it, beforeEach, afterEach, expect, vi } from 'vitest'
import { fakeDb } from '@/test/fake-db'
import { renderWithQuery } from '@/test/render-with-query'
import { NewMovementButton } from '@/features/movements/NewMovementButton'
import { PlannerPage } from './PlannerPage'
import { monthlyApi } from './api'

vi.mock('./api', () => ({ monthlyApi: { list: vi.fn(), schedule: vi.fn(), cancel: vi.fn() } }))
vi.mock('@/features/accounts/api', async () => (await import('@/test/fake-db')).fakeDb.accountsApi)
vi.mock(
  '@/features/categories/api',
  async () => (await import('@/test/fake-db')).fakeDb.categoriesApi,
)
vi.mock(
  '@/features/movements/api',
  async () => (await import('@/test/fake-db')).fakeDb.movementsApi,
)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 9, 15, 12))
  fakeDb.reset({
    accounts: [{ name: 'Banco' }],
    categories: [
      { name: 'Alquiler', kind: 'expense' },
      { name: 'Sueldo', kind: 'income' },
    ],
  })
  vi.mocked(monthlyApi.list).mockReset().mockResolvedValue([])
  vi.mocked(monthlyApi.schedule).mockReset().mockResolvedValue(undefined)
  vi.mocked(monthlyApi.cancel).mockReset().mockResolvedValue(undefined)
})
afterEach(() => vi.useRealTimers())

function rule() {
  const account = fakeDb.accounts()[0]
  if (!account) throw new Error()
  return {
    id: 'r',
    account_id: account.id,
    amount: 10000,
    currency: 'ARS' as const,
    starts_on: '2026-10-31',
    next_on: '2026-10-31',
    description: null,
    category: { kind: 'expense' as const, name: 'Alquiler', archived_at: null },
    account: { name: 'Banco', archived_at: null },
  }
}
it('shows the month grid, filters by day, and projects the 31st onto November 30', async () => {
  const user = userEvent.setup()
  vi.mocked(monthlyApi.list).mockResolvedValue([
    rule(),
    {
      ...rule(),
      id: 's',
      starts_on: '2026-10-21',
      next_on: '2026-10-21',
      amount: 4000,
      category: { kind: 'income', name: 'Sueldo', archived_at: null },
    },
  ])
  renderWithQuery(<PlannerPage />)
  await user.click(await screen.findByRole('button', { name: '31/10/2026 · Saldo negativo' }))
  expect(screen.getAllByRole('article')).toHaveLength(1)
  expect(screen.getByText('Saldo negativo · -$ 60,00')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Ver todo el mes' }))
  expect(screen.getAllByRole('article')).toHaveLength(2)
  await user.click(screen.getByRole('button', { name: 'Mes siguiente' }))
  expect(screen.getByText('30/11/2026 · Banco')).toBeInTheDocument()
})
it('confirms cancellation and refreshes the agenda', async () => {
  const user = userEvent.setup()
  vi.mocked(monthlyApi.list).mockResolvedValueOnce([rule()])
  renderWithQuery(<PlannerPage />)
  await user.click(await screen.findByRole('button', { name: 'Dejar de repetir' }))
  expect(monthlyApi.cancel).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Cancelar fijo' }))
  expect(monthlyApi.cancel).toHaveBeenCalledWith('r', expect.anything())
  expect(await screen.findByText(/Todavía no tenés fijos/)).toBeInTheDocument()
})
it.each([true, false])(
  'schedules from the calendar or New movement without charging twice (%s)',
  async (calendar) => {
    const user = userEvent.setup()
    renderWithQuery(calendar ? <PlannerPage /> : <NewMovementButton />)
    await user.click(
      screen.getByRole('button', { name: calendar ? 'Programar un fijo' : 'Nuevo movimiento' }),
    )
    const dialog = within(await screen.findByRole('dialog'))
    await user.type(await dialog.findByLabelText('Monto'), '123,45')
    if (!calendar)
      await user.click(dialog.getByRole('checkbox', { name: 'Repetir todos los meses' }))
    await user.click(dialog.getByRole('radio', { name: 'Alquiler' }))
    fireEvent.change(dialog.getByLabelText('Fecha'), { target: { value: '2026-10-14' } })
    await user.click(dialog.getByRole('button', { name: 'Programar' }))
    expect(dialog.getByText('Elegí hoy o una fecha futura.')).toBeInTheDocument()
    expect(monthlyApi.schedule).not.toHaveBeenCalled()
    fireEvent.change(dialog.getByLabelText('Fecha'), { target: { value: '2026-10-31' } })
    await user.click(dialog.getByRole('button', { name: 'Programar' }))
    await waitFor(() =>
      expect(monthlyApi.schedule).toHaveBeenCalledWith(
        expect.objectContaining({
          occurredOn: '2026-10-31',
          amount: { amount: 12345, currency: 'ARS' },
        }),
      ),
    )
    expect(fakeDb.movements()).toHaveLength(0)
  },
)
it('recovers from a failed load and hides paused dates', async () => {
  vi.mocked(monthlyApi.list)
    .mockRejectedValueOnce(new Error('Sin conexión'))
    .mockResolvedValue([{ ...rule(), account: { name: 'Banco', archived_at: '2026-10-14' } }])
  renderWithQuery(<PlannerPage />)
  await userEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))
  expect(await screen.findByText(/Pausado por cuenta/)).toBeInTheDocument()
  expect(
    await screen.findByText('No hay movimientos pendientes para este mes.'),
  ).toBeInTheDocument()
})

it('marks days in the red with a warning icon, not only a colored dot (spec 023)', async () => {
  const user = userEvent.setup()
  vi.mocked(monthlyApi.list).mockResolvedValue([
    rule(),
    {
      ...rule(),
      id: 's',
      starts_on: '2026-10-21',
      next_on: '2026-10-21',
      category: { kind: 'income', name: 'Sueldo', archived_at: null },
    },
    { ...rule(), id: 't', starts_on: '2026-10-25', next_on: '2026-10-25', amount: 20000 },
  ])
  renderWithQuery(<PlannerPage />)

  // Named once by the button; the icon adds nothing to it
  const negative = await screen.findByRole('button', { name: '31/10/2026 · Saldo negativo' })
  const common = screen.getByRole('button', { name: '21/10/2026' })
  const icon = () => negative.querySelector('svg')
  expect(icon()).toHaveAttribute('aria-hidden', 'true')
  expect(icon()).toHaveAttribute('fill', 'currentColor')
  expect(negative.querySelector('span')).not.toBeInTheDocument()
  expect(common.querySelector('svg')).not.toBeInTheDocument()
  expect(common.querySelector('span')).toBeInTheDocument()

  await user.click(negative)

  expect(negative).toHaveAttribute('aria-pressed', 'true')
  expect(icon()).toBeInTheDocument()

  const legend = screen.getByText(/Elegí un día marcado para ver sus movimientos\./)
  expect(within(legend).getByText('Saldo negativo').querySelector('svg')).toHaveAttribute(
    'aria-hidden',
    'true',
  )
  expect(screen.queryByText(/punto rojo/)).not.toBeInTheDocument()
})
