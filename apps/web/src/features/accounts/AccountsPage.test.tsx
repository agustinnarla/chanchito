import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from '@/test/fake-db'
import { renderWithQuery } from '@/test/render-with-query'
import { AccountsPage } from './AccountsPage'

vi.mock('./api', async () => (await import('@/test/fake-db')).fakeDb.accountsApi)
vi.mock(
  '@/features/transfers/api',
  async () => (await import('@/test/fake-db')).fakeDb.transfersApi,
)

function group(name: 'Pesos' | 'Dólares' | 'Archivadas') {
  return screen.getByRole('region', { name })
}

/** Name and balance of each account in a group, in order. */
function rowsIn(name: 'Pesos' | 'Dólares') {
  return within(group(name))
    .getAllByRole('button', { name: /^Editar / })
    .map((button) => button.textContent)
}

async function openNew() {
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Nueva cuenta' }))
  const dialog = await screen.findByRole('dialog', { name: 'Nueva cuenta' })
  return { user, dialog }
}

async function openEdit(name: string) {
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: `Editar ${name}` }))
  const dialog = await screen.findByRole('dialog', { name: 'Editar cuenta' })
  return { user, dialog }
}

const SEED = {
  categories: [
    { name: 'Sueldo', kind: 'income' as const },
    { name: 'Comida', kind: 'expense' as const },
  ],
  accounts: [
    { name: 'Mercado Pago', initialBalance: 1000000 },
    { name: 'Banco', initialBalance: 5000000 },
    { name: 'Ahorro', currency: 'USD' as const, initialBalance: 10000 },
  ],
  movements: [
    { category: 'Sueldo', account: 'Banco', amount: 20000000, occurredOn: '2026-10-01' },
    { category: 'Comida', account: 'Banco', amount: 500000, occurredOn: '2026-10-02' },
  ],
  transfers: [{ from: 'Banco', to: 'Mercado Pago', amount: 300000, occurredOn: '2026-10-03' }],
}

describe('AccountsPage', () => {
  beforeEach(() => {
    fakeDb.reset()
  })

  it('shows accounts by currency, alphabetically, with their balance and each total', async () => {
    fakeDb.reset(SEED)
    renderWithQuery(<AccountsPage />)

    await waitFor(() =>
      expect(rowsIn('Pesos')).toEqual([
        // 50.000 + 200.000 − 5.000 − 3.000
        'Banco$ 242.000,00',
        // 10.000 + 3.000
        'Mercado Pago$ 13.000,00',
      ]),
    )
    expect(rowsIn('Dólares')).toEqual(['AhorroUS$ 100,00'])
    expect(within(group('Pesos')).getByText('$ 255.000,00')).toBeInTheDocument()
    expect(within(group('Dólares')).getAllByText('US$ 100,00')).toHaveLength(2)
  })

  it('says when there are no accounts', async () => {
    renderWithQuery(<AccountsPage />)

    expect(await screen.findByText(/Todavía no tenés cuentas/)).toBeInTheDocument()
  })

  it('shows a negative balance in red', async () => {
    fakeDb.reset({ accounts: [{ name: 'Descubierto', initialBalance: -150000 }] })
    renderWithQuery(<AccountsPage />)

    const row = await screen.findByRole('button', { name: 'Editar Descubierto' })
    expect(await within(row).findByText('-$ 1.500,00')).toHaveClass('text-destructive')
  })

  it('shows an error and retries when accounts fail to load', async () => {
    fakeDb.accountsApi.listAccounts.mockRejectedValueOnce(
      new Error('No se pudieron cargar las cuentas.'),
    )
    renderWithQuery(<AccountsPage />)

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('No se pudieron cargar las cuentas.')
    await userEvent.setup().click(within(alert).getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText(/Todavía no tenés cuentas/)).toBeInTheDocument()
  })

  it('shows an error when balances fail to load', async () => {
    fakeDb.reset(SEED)
    fakeDb.accountsApi.listAccountFlows.mockRejectedValueOnce(
      new Error('No se pudieron calcular los saldos.'),
    )
    renderWithQuery(<AccountsPage />)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudieron calcular los saldos.',
    )
    expect(rowsIn('Pesos')).toEqual(['BancoNo disponible', 'Mercado PagoNo disponible'])
  })

  describe('while balances are calculated (spec 023)', () => {
    const { listAccountFlows } = fakeDb.accountsApi
    const CALCULATING = 'Calculando saldos…'
    const edit = (name: string) => screen.getByRole('button', { name: `Editar ${name}` })

    afterEach(() => listAccountFlows.mockRestore())
    beforeEach(() => fakeDb.reset(SEED))

    /** Balances that answer when the test says so. */
    async function holdBalances() {
      const flows = await listAccountFlows()
      let answer = () => {}
      listAccountFlows.mockImplementationOnce(
        () => new Promise((resolve) => (answer = () => resolve(flows))),
      )
      return () => act(async () => answer())
    }

    it('says so once and keeps editing disabled until they arrive', async () => {
      const answer = await holdBalances()
      renderWithQuery(<AccountsPage />)
      const user = userEvent.setup()

      await screen.findByRole('button', { name: 'Editar Banco' })
      expect(screen.getByRole('status')).toHaveTextContent(CALCULATING)
      expect(screen.getAllByText(CALCULATING)).toHaveLength(1)
      expect(edit('Banco')).toBeDisabled()
      expect(edit('Ahorro')).toBeDisabled()
      expect(screen.queryByText('…', { exact: false, selector: 'span' })).not.toBeInTheDocument()
      expect(rowsIn('Pesos')).toEqual(['Banco', 'Mercado Pago'])
      expect(screen.getByRole('button', { name: 'Nueva cuenta' })).toBeEnabled()
      expect(screen.getByRole('button', { name: 'Transferir' })).toBeEnabled()

      // An early click must not open the dialog later, on its own
      await user.click(edit('Banco'))
      await answer()

      await waitFor(() => expect(edit('Banco')).toBeEnabled())
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.queryByText(CALCULATING)).not.toBeInTheDocument()
      expect(rowsIn('Pesos')[0]).toBe('Banco$ 242.000,00')
    })

    it('recovers balances and editing with Reintentar after a failure', async () => {
      listAccountFlows.mockRejectedValueOnce(new Error('No se pudieron calcular los saldos.'))
      renderWithQuery(<AccountsPage />)
      const user = userEvent.setup()

      const alert = await screen.findByRole('alert')
      expect(screen.queryByText(CALCULATING)).not.toBeInTheDocument()
      expect(edit('Banco')).toBeDisabled()
      expect(within(group('Pesos')).getByRole('heading').nextElementSibling).toHaveTextContent(
        'Total No disponible',
      )

      await user.click(within(alert).getByRole('button', { name: 'Reintentar' }))

      await waitFor(() => expect(edit('Banco')).toBeEnabled())
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      await user.click(edit('Banco'))
      expect(await screen.findByRole('dialog', { name: 'Editar cuenta' })).toBeInTheDocument()
    })

    it('keeps balances and editing when an update fails', async () => {
      const { queryClient } = renderWithQuery(<AccountsPage />)
      await waitFor(() => expect(rowsIn('Pesos')[0]).toBe('Banco$ 242.000,00'))
      listAccountFlows.mockRejectedValue(new Error('No se pudieron calcular los saldos.'))

      await act(() => queryClient.refetchQueries())

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'No se pudieron calcular los saldos.',
      )
      expect(rowsIn('Pesos')[0]).toBe('Banco$ 242.000,00')
      expect(edit('Banco')).toBeEnabled()
    })
  })

  describe('create', () => {
    it('creates an account with how much there is today as its balance', async () => {
      renderWithQuery(<AccountsPage />)
      const { user, dialog } = await openNew()

      expect(within(dialog).getByRole('radio', { name: 'Pesos' })).toBeChecked()
      await user.type(within(dialog).getByLabelText('Nombre'), 'Mercado Pago')
      await user.type(within(dialog).getByLabelText('¿Cuánto tenés hoy?'), '25.000')
      await user.click(within(dialog).getByRole('radio', { name: 'Celular' }))
      await user.click(within(dialog).getByRole('button', { name: 'Crear' }))

      expect(await screen.findByText('Cuenta creada')).toBeInTheDocument()
      await waitFor(() => expect(rowsIn('Pesos')).toEqual(['Mercado Pago$ 25.000,00']))
      expect(fakeDb.accounts()).toMatchObject([
        { name: 'Mercado Pago', emoji: 'mobile_phone', currency: 'ARS' },
      ])
    })

    it('creates a dollar account starting at zero', async () => {
      renderWithQuery(<AccountsPage />)
      const { user, dialog } = await openNew()

      await user.type(within(dialog).getByLabelText('Nombre'), 'Ahorro')
      await user.click(within(dialog).getByRole('radio', { name: 'Dólares' }))
      await user.click(within(dialog).getByRole('button', { name: 'Crear' }))

      await waitFor(() => expect(rowsIn('Dólares')).toEqual(['AhorroUS$ 0,00']))
    })

    it('shows the errors of an empty name and an invalid balance', async () => {
      renderWithQuery(<AccountsPage />)
      const { user, dialog } = await openNew()

      await user.type(within(dialog).getByLabelText('¿Cuánto tenés hoy?'), 'mucho')
      await user.click(within(dialog).getByRole('button', { name: 'Crear' }))

      expect(within(dialog).getByText('Ingresá un nombre.')).toBeInTheDocument()
      expect(
        within(dialog).getByText('El monto no es válido. Usá el formato 1.234,56.'),
      ).toBeInTheDocument()
      expect(fakeDb.accountsApi.createAccount).not.toHaveBeenCalled()
    })

    it('shows the error of a repeated name', async () => {
      fakeDb.reset({ accounts: [{ name: 'Banco' }] })
      renderWithQuery(<AccountsPage />)
      const { user, dialog } = await openNew()

      await user.type(within(dialog).getByLabelText('Nombre'), 'banco')
      await user.click(within(dialog).getByRole('button', { name: 'Crear' }))

      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        'Ya tenés una cuenta en pesos con ese nombre.',
      )
    })
  })

  describe('edit', () => {
    it('renames it and changes its emoji, keeping the balance', async () => {
      fakeDb.reset(SEED)
      renderWithQuery(<AccountsPage />)
      const { user, dialog } = await openEdit('Mercado Pago')

      expect(within(dialog).queryByRole('radiogroup', { name: 'Moneda' })).not.toBeInTheDocument()
      const name = within(dialog).getByLabelText('Nombre')
      await user.clear(name)
      await user.type(name, 'MP')
      await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))

      expect(await screen.findByText('Cuenta guardada')).toBeInTheDocument()
      await waitFor(() => expect(rowsIn('Pesos')).toEqual(['Banco$ 242.000,00', 'MP$ 13.000,00']))
    })

    it("adjusts today's balance without creating movements", async () => {
      fakeDb.reset(SEED)
      renderWithQuery(<AccountsPage />)
      const { user, dialog } = await openEdit('Banco')

      const balance = within(dialog).getByLabelText('Saldo de hoy')
      expect(balance).toHaveValue('242000')
      await user.clear(balance)
      await user.type(balance, '240.000')
      await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))

      await waitFor(() => expect(rowsIn('Pesos')[0]).toBe('Banco$ 240.000,00'))
      // 50.000 − 2.000: the initial balance absorbs the difference
      expect(fakeDb.accounts().find((a) => a.name === 'Banco')?.initialBalance.amount).toBe(4800000)
      expect(fakeDb.movements()).toHaveLength(2)
    })

    it('accepts a negative balance', async () => {
      fakeDb.reset({ accounts: [{ name: 'Banco', initialBalance: 100 }] })
      renderWithQuery(<AccountsPage />)
      const { user, dialog } = await openEdit('Banco')

      const balance = within(dialog).getByLabelText('Saldo de hoy')
      await user.clear(balance)
      await user.type(balance, '-500')
      await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))

      const row = await screen.findByRole('button', { name: 'Editar Banco' })
      expect(await within(row).findByText('-$ 500,00')).toHaveClass('text-destructive')
    })
  })

  describe('delete', () => {
    it('deletes an account without movements', async () => {
      fakeDb.reset({ accounts: [{ name: 'Banco' }, { name: 'Vieja' }] })
      renderWithQuery(<AccountsPage />)
      const { user, dialog } = await openEdit('Vieja')

      await user.click(within(dialog).getByRole('button', { name: 'Eliminar' }))
      const confirm = await screen.findByRole('alertdialog', { name: '¿Eliminar «Vieja»?' })
      await user.click(within(confirm).getByRole('button', { name: 'Eliminar' }))

      expect(await screen.findByText('Se eliminó «Vieja».')).toBeInTheDocument()
      await waitFor(() => expect(rowsIn('Pesos')).toEqual(['Banco$ 0,00']))
    })

    it('archives an account with movements, and restores it', async () => {
      fakeDb.reset(SEED)
      renderWithQuery(<AccountsPage />)
      const { user, dialog } = await openEdit('Banco')

      await user.click(within(dialog).getByRole('button', { name: 'Eliminar' }))
      const confirm = await screen.findByRole('alertdialog')
      await user.click(within(confirm).getByRole('button', { name: 'Eliminar' }))

      expect(
        await screen.findByText('«Banco» tiene movimientos, así que se archivó.'),
      ).toBeInTheDocument()
      await waitFor(() => expect(rowsIn('Pesos')).toEqual(['Mercado Pago$ 13.000,00']))

      await user.click(screen.getByRole('button', { name: 'Archivadas (1)' }))
      const archived = group('Archivadas')
      expect(within(archived).getByText('$ 242.000,00')).toBeInTheDocument()
      await user.click(within(archived).getByRole('button', { name: 'Restaurar Banco' }))

      expect(await screen.findByText('Se restauró «Banco».')).toBeInTheDocument()
      await waitFor(() => expect(rowsIn('Pesos')).toHaveLength(2))
    })

    it('shows why an archived account in use cannot be deleted', async () => {
      fakeDb.reset({
        categories: SEED.categories,
        accounts: [{ name: 'Vieja', archived: true }],
        movements: [{ category: 'Comida', account: 'Vieja' }],
      })
      renderWithQuery(<AccountsPage />)
      const user = userEvent.setup()

      await user.click(await screen.findByRole('button', { name: 'Archivadas (1)' }))
      await user.click(screen.getByRole('button', { name: 'Eliminar Vieja' }))
      const confirm = await screen.findByRole('alertdialog')
      expect(confirm).toHaveTextContent('Esta acción no se puede deshacer.')
      await user.click(within(confirm).getByRole('button', { name: 'Eliminar' }))

      expect(await within(confirm).findByRole('alert')).toHaveTextContent(
        '«Vieja» tiene movimientos, así que no se puede eliminar.',
      )
    })

    it('shows an error toast when restoring fails', async () => {
      fakeDb.reset({ accounts: [{ name: 'Vieja', archived: true }] })
      fakeDb.accountsApi.restoreAccount.mockRejectedValueOnce(
        new Error('No se pudo restaurar la cuenta. Probá de nuevo.'),
      )
      renderWithQuery(<AccountsPage />)
      const user = userEvent.setup()

      await user.click(await screen.findByRole('button', { name: 'Archivadas (1)' }))
      await user.click(screen.getByRole('button', { name: 'Restaurar Vieja' }))

      expect(
        await screen.findByText('No se pudo restaurar la cuenta. Probá de nuevo.'),
      ).toBeInTheDocument()
    })
  })
})
