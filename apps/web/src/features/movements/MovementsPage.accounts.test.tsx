import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb, type FakeSeed } from '@/test/fake-db'
import { renderWithQuery } from '@/test/render-with-query'
import { MovementsPage } from './MovementsPage'

vi.mock(
  '@/features/categories/api',
  async () => (await import('@/test/fake-db')).fakeDb.categoriesApi,
)
vi.mock('./api', async () => (await import('@/test/fake-db')).fakeDb.movementsApi)
vi.mock('@/features/savings/api', async () => (await import('@/test/fake-db')).fakeDb.savingsApi)
vi.mock(
  '@/features/investments/api',
  async () => (await import('@/test/fake-db')).fakeDb.investmentsApi,
)
vi.mock('@/features/accounts/api', async () => (await import('@/test/fake-db')).fakeDb.accountsApi)
vi.mock(
  '@/features/transfers/api',
  async () => (await import('@/test/fake-db')).fakeDb.transfersApi,
)

// Spec 015: movements with their account, the account filter and transfers in the list
const seed: FakeSeed = {
  categories: [
    { name: 'Comida', kind: 'expense' },
    { name: 'Sueldo', kind: 'income' },
  ],
  accounts: [
    { name: 'Banco' },
    { name: 'Efectivo' },
    { name: 'Mercado Pago' },
    { name: 'Dólares', currency: 'USD' },
  ],
  movements: [
    { category: 'Sueldo', account: 'Banco', amount: 10000000, occurredOn: '2026-10-01' },
    {
      category: 'Comida',
      account: 'Efectivo',
      amount: 500000,
      occurredOn: '2026-10-05',
      description: 'Pizza',
    },
  ],
  transfers: [
    { from: 'Banco', to: 'Efectivo', amount: 1000000, occurredOn: '2026-10-03' },
    { from: 'Banco', to: 'Efectivo', amount: 1, occurredOn: '2026-09-03' },
  ],
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 9, 15, 12, 0))
  fakeDb.reset(seed)
})

afterEach(() => {
  vi.useRealTimers()
})

function rows() {
  return within(screen.getByRole('region', { name: 'Movimientos de octubre 2026' }))
    .getAllByRole('listitem')
    .map((li) => li.textContent)
}

async function renderPage(route = '/movimientos?mes=2026-10') {
  const result = renderWithQuery(<MovementsPage />, { route })
  await waitFor(() => expect(rows()).toHaveLength(3))
  return { ...result, user: userEvent.setup() }
}

describe('MovementsPage with accounts', () => {
  it('shows the account of each movement, and transfers without a sign', async () => {
    await renderPage()

    expect(rows()).toEqual([
      'ComidaEfectivo · Pizza-$ 5.000,00',
      'Transferencia · Banco → EfectivoEntre tus cuentas$ 10.000,00',
      'SueldoBanco · Sin descripción+$ 100.000,00',
    ])
  })

  it('does not show the account with a single one', async () => {
    fakeDb.reset({
      categories: seed.categories,
      movements: [{ category: 'Comida', amount: 500, occurredOn: '2026-10-05' }],
    })
    renderWithQuery(<MovementsPage />, { route: '/movimientos?mes=2026-10' })

    await waitFor(() => expect(rows()).toEqual(['ComidaSin descripción-$ 5,00']))
    expect(screen.queryByLabelText('Cuenta')).not.toBeInTheDocument()
  })

  it('filters by account, signing its transfers, and remembers it in the URL', async () => {
    const { user, router } = await renderPage()

    await user.selectOptions(screen.getByLabelText('Cuenta'), 'Banco')

    expect(rows()).toEqual([
      'Transferencia · Banco → EfectivoEntre tus cuentas-$ 10.000,00',
      'SueldoBanco · Sin descripción+$ 100.000,00',
    ])
    const banco = fakeDb.accounts().find((a) => a.name === 'Banco')
    expect(router.state.location.search).toBe(`?mes=2026-10&cuenta=${banco?.id}`)

    await user.selectOptions(screen.getByLabelText('Cuenta'), 'Efectivo')

    expect(rows()).toEqual([
      'ComidaEfectivo · Pizza-$ 5.000,00',
      'Transferencia · Banco → EfectivoEntre tus cuentas+$ 10.000,00',
    ])
  })

  it('filters by "Transferencias", and leaves them out when filtering by category', async () => {
    const { user } = await renderPage()

    await user.click(screen.getByRole('radio', { name: 'Transferencias' }))
    expect(rows()).toEqual(['Transferencia · Banco → EfectivoEntre tus cuentas$ 10.000,00'])
    expect(screen.getByLabelText('Categoría')).toBeDisabled()

    await user.click(screen.getByRole('radio', { name: 'Todos' }))
    await user.selectOptions(screen.getByLabelText('Categoría'), 'Comida')
    expect(rows()).toEqual(['ComidaEfectivo · Pizza-$ 5.000,00'])
  })

  it('reads the account filter from the URL, ignoring unknown accounts', async () => {
    const banco = fakeDb.accounts().find((a) => a.name === 'Banco')
    renderWithQuery(<MovementsPage />, { route: `/movimientos?mes=2026-10&cuenta=${banco?.id}` })

    await waitFor(() => expect(rows()).toHaveLength(2))
    expect(screen.getByLabelText('Cuenta')).toHaveDisplayValue('Banco')
  })

  it('ignores an unknown account in the URL', async () => {
    renderWithQuery(<MovementsPage />, { route: '/movimientos?mes=2026-10&cuenta=nope' })

    await waitFor(() => expect(rows()).toHaveLength(3))
  })

  describe('transfers', () => {
    it('transfers between two accounts of the same currency, without changing the month', async () => {
      const { user } = await renderPage()

      await user.click(screen.getByRole('button', { name: 'Transferir' }))
      const dialog = await screen.findByRole('dialog', { name: 'Transferir' })
      await user.selectOptions(await within(dialog).findByLabelText('Desde'), 'Mercado Pago')
      // Only the other accounts in pesos
      expect(
        within(within(dialog).getByLabelText('Hacia'))
          .getAllByRole('option')
          .map((o) => o.textContent),
      ).toEqual(['Elegí una cuenta', 'Banco', 'Efectivo'])
      await user.selectOptions(within(dialog).getByLabelText('Hacia'), 'Banco')
      await user.type(within(dialog).getByLabelText('Monto'), '2.500')
      await user.type(within(dialog).getByLabelText('Descripción (opcional)'), 'Devolución')
      await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))

      expect(await screen.findByText('Transferencia guardada')).toBeInTheDocument()
      await waitFor(() => expect(rows()).toHaveLength(4))
      expect(rows()[0]).toBe('Transferencia · Mercado Pago → BancoDevolución$ 2.500,00')
      expect(fakeDb.movements()).toHaveLength(2)
    })

    it('says when there is no other account in that currency', async () => {
      const { user } = await renderPage()

      await user.click(screen.getByRole('button', { name: 'Transferir' }))
      const dialog = await screen.findByRole('dialog', { name: 'Transferir' })
      await user.selectOptions(await within(dialog).findByLabelText('Desde'), 'Dólares')

      expect(
        within(dialog).getByText('Necesitás otra cuenta en dólares para transferir.'),
      ).toBeInTheDocument()
      expect(within(dialog).getByLabelText('Hacia')).toBeDisabled()
      expect(within(dialog).getByRole('button', { name: 'Guardar' })).toBeDisabled()
    })

    it('shows the errors of a missing target and amount', async () => {
      const { user } = await renderPage()

      await user.click(screen.getByRole('button', { name: 'Transferir' }))
      const dialog = await screen.findByRole('dialog', { name: 'Transferir' })
      await within(dialog).findByLabelText('Desde')
      await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))

      expect(within(dialog).getByLabelText('Hacia')).toHaveAccessibleDescription(
        'Elegí a qué cuenta.',
      )
      expect(within(dialog).getByLabelText('Monto')).toHaveAccessibleDescription(
        'Ingresá un monto.',
      )
      expect(fakeDb.transfersApi.createTransfer).not.toHaveBeenCalled()
    })

    it('shows a save error and keeps the dialog open', async () => {
      fakeDb.transfersApi.createTransfer.mockRejectedValueOnce(
        new Error('No se pudo guardar la transferencia. Revisá tu conexión y probá de nuevo.'),
      )
      const { user } = await renderPage()

      await user.click(screen.getByRole('button', { name: 'Transferir' }))
      const dialog = await screen.findByRole('dialog', { name: 'Transferir' })
      await user.selectOptions(await within(dialog).findByLabelText('Hacia'), 'Efectivo')
      await user.type(within(dialog).getByLabelText('Monto'), '10')
      await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))

      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        'No se pudo guardar la transferencia.',
      )
    })

    it('edits a transfer from its menu', async () => {
      const { user } = await renderPage()

      await user.click(
        screen.getByRole('button', {
          name: 'Acciones de la transferencia de Banco a Efectivo del 03/10/2026',
        }),
      )
      await user.click(await screen.findByRole('menuitem', { name: 'Editar' }))
      const dialog = await screen.findByRole('dialog', { name: 'Editar transferencia' })

      expect(within(dialog).getByLabelText('Desde')).toHaveDisplayValue('Banco')
      expect(within(dialog).getByLabelText('Hacia')).toHaveDisplayValue('Efectivo')
      const amount = within(dialog).getByLabelText('Monto')
      expect(amount).toHaveValue('10000')
      await user.clear(amount)
      await user.type(amount, '12.000')
      await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))

      await waitFor(() =>
        expect(rows()[1]).toBe('Transferencia · Banco → EfectivoEntre tus cuentas$ 12.000,00'),
      )
    })

    it('deletes a transfer after confirming', async () => {
      const { user } = await renderPage()

      await user.click(
        screen.getByRole('button', {
          name: 'Acciones de la transferencia de Banco a Efectivo del 03/10/2026',
        }),
      )
      await user.click(await screen.findByRole('menuitem', { name: 'Eliminar' }))
      const confirm = await screen.findByRole('alertdialog', {
        name: '¿Eliminar esta transferencia?',
      })
      expect(confirm).toHaveTextContent('Banco → Efectivo · 03/10/2026 · $ 10.000,00')
      await user.click(within(confirm).getByRole('button', { name: 'Eliminar' }))

      expect(await screen.findByText('Transferencia eliminada')).toBeInTheDocument()
      await waitFor(() => expect(rows()).toHaveLength(2))
    })

    it('shows why a transfer could not be deleted', async () => {
      fakeDb.transfersApi.deleteTransfer.mockRejectedValueOnce(
        new Error('No se pudo eliminar la transferencia. Probá de nuevo.'),
      )
      const { user } = await renderPage()

      await user.click(
        screen.getByRole('button', {
          name: 'Acciones de la transferencia de Banco a Efectivo del 03/10/2026',
        }),
      )
      await user.click(await screen.findByRole('menuitem', { name: 'Eliminar' }))
      const confirm = await screen.findByRole('alertdialog')
      await user.click(within(confirm).getByRole('button', { name: 'Eliminar' }))

      expect(await within(confirm).findByRole('alert')).toHaveTextContent(
        'No se pudo eliminar la transferencia. Probá de nuevo.',
      )
    })
  })
})
