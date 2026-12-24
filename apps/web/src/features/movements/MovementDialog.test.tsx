import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from '@/test/fake-db'
import { renderWithQuery } from '@/test/render-with-query'
import { MovementError } from '@chanchito/data'
import { MovementDialog } from './MovementDialog'
import { NewMovementButton } from './NewMovementButton'

vi.mock(
  '@/features/categories/api',
  async () => (await import('@/test/fake-db')).fakeDb.categoriesApi,
)
vi.mock('./api', async () => (await import('@/test/fake-db')).fakeDb.movementsApi)
const schedule = vi.hoisted(() => vi.fn())
vi.mock('@/features/planner/api', () => ({ monthlyApi: { schedule } }))
vi.mock('@/features/accounts/api', async () => (await import('@/test/fake-db')).fakeDb.accountsApi)
vi.mock(
  '@/features/transfers/api',
  async () => (await import('@/test/fake-db')).fakeDb.transfersApi,
)

const categories = [
  { name: 'Supermercado', kind: 'expense' as const },
  { name: 'Alquiler', kind: 'expense' as const },
  { name: 'Salidas', kind: 'expense' as const, archived: true },
  { name: 'Sueldo', kind: 'income' as const },
]

const accounts = [
  { name: 'Efectivo' },
  { name: 'Banco' },
  { name: 'Dólares', currency: 'USD' as const },
  { name: 'Vieja', archived: true },
]

beforeEach(() => {
  // 23:30 on Oct 31 in Argentina is already Nov 1 in UTC.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 9, 31, 23, 30))
  fakeDb.reset({ categories, accounts })
})

afterEach(() => {
  vi.useRealTimers()
})

async function openDialog() {
  const user = userEvent.setup()
  renderWithQuery(<NewMovementButton />)
  await user.click(screen.getByRole('button', { name: 'Nuevo movimiento' }))
  const dialog = await screen.findByRole('dialog', { name: 'Nuevo movimiento' })
  await within(dialog).findByLabelText('Monto')
  return { user, dialog }
}

function categoryGroup(dialog: HTMLElement) {
  return within(dialog).getByRole('radiogroup', { name: 'Categoría' })
}

function optionNames(dialog: HTMLElement) {
  return within(categoryGroup(dialog))
    .getAllByRole('radio')
    .map((option) => option.textContent)
}

describe('new movement dialog', () => {
  it('starts with Gasto, the first account alphabetically and the local date of today', async () => {
    const { dialog } = await openDialog()

    expect(within(dialog).getByRole('radio', { name: 'Gasto' })).toBeChecked()
    expect(within(dialog).getByLabelText('Cuenta')).toHaveDisplayValue('Banco')
    expect(within(dialog).getByLabelText('Fecha')).toHaveValue('2026-10-31')
  })

  it("starts with the last movement's account", async () => {
    fakeDb.reset({
      categories,
      accounts,
      movements: [{ category: 'Alquiler', account: 'Efectivo' }],
    })
    const { dialog } = await openDialog()

    expect(within(dialog).getByLabelText('Cuenta')).toHaveDisplayValue('Efectivo')
  })

  it('offers active accounts grouped by currency instead of a currency choice', async () => {
    const { dialog } = await openDialog()

    const select = within(dialog).getByLabelText('Cuenta')
    expect(
      within(select)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Banco', 'Efectivo', 'Dólares'])
    expect(within(select).getByRole('group', { name: 'Pesos' })).toBeInTheDocument()
    expect(within(dialog).queryByRole('radiogroup', { name: 'Moneda' })).not.toBeInTheDocument()
  })

  it('points to Cuentas when there are no active accounts', async () => {
    fakeDb.reset({ categories, accounts: [{ name: 'Vieja', archived: true }] })
    const user = userEvent.setup()
    renderWithQuery(<NewMovementButton />)
    await user.click(screen.getByRole('button', { name: 'Nuevo movimiento' }))
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo movimiento' })

    expect(await within(dialog).findByText(/Primero creá una cuenta/)).toBeInTheDocument()
    expect(within(dialog).getByRole('link', { name: 'Ir a Cuentas' })).toHaveAttribute(
      'href',
      '/cuentas',
    )
    expect(within(dialog).queryByLabelText('Monto')).not.toBeInTheDocument()
  })

  it('offers only active categories of the chosen kind, in alphabetical order', async () => {
    const { user, dialog } = await openDialog()

    expect(optionNames(dialog)).toEqual(['Alquiler', 'Supermercado'])

    await user.click(within(dialog).getByRole('radio', { name: 'Ingreso' }))

    expect(optionNames(dialog)).toEqual(['Sueldo'])
  })

  it('saves an expense and closes', async () => {
    const { user, dialog } = await openDialog()

    await user.type(within(dialog).getByLabelText('Monto'), '1.234,56')
    await user.click(await within(dialog).findByRole('radio', { name: 'Supermercado' }))
    await user.type(within(dialog).getByLabelText('Descripción (opcional)'), '  Compra   del mes ')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Movimiento guardado')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(fakeDb.movements()).toEqual([
      expect.objectContaining({
        amount: { amount: 123456, currency: 'ARS' },
        occurredOn: '2026-10-31',
        description: 'Compra del mes',
        category: expect.objectContaining({ name: 'Supermercado' }),
        account: expect.objectContaining({ name: 'Banco' }),
      }),
    ])
  })

  it('saves an income in a dollar account, in dollars, with a blank description as empty', async () => {
    const { user, dialog } = await openDialog()

    await user.click(within(dialog).getByRole('radio', { name: 'Ingreso' }))
    await user.selectOptions(within(dialog).getByLabelText('Cuenta'), 'Dólares')
    expect(within(dialog).getByText('US$')).toBeInTheDocument()
    await user.type(within(dialog).getByLabelText('Monto'), '100')
    await user.click(await within(dialog).findByRole('radio', { name: 'Sueldo' }))
    await user.type(within(dialog).getByLabelText('Descripción (opcional)'), '   ')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(fakeDb.movements()).toHaveLength(1))
    expect(fakeDb.movements()[0]).toMatchObject({
      amount: { amount: 10000, currency: 'USD' },
      description: null,
      category: { name: 'Sueldo', kind: 'income' },
      account: { name: 'Dólares' },
    })
  })

  it('lets the date be changed', async () => {
    const { user, dialog } = await openDialog()

    const date = within(dialog).getByLabelText('Fecha')
    await user.clear(date)
    await user.type(date, '2026-09-15')
    await user.type(within(dialog).getByLabelText('Monto'), '10')
    await user.click(await within(dialog).findByRole('radio', { name: 'Alquiler' }))
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(fakeDb.movements()[0]?.occurredOn).toBe('2026-09-15'))
  })

  it.each([
    ['', 'Ingresá un monto.'],
    ['0', 'El monto tiene que ser mayor a 0.'],
    ['-5', 'El monto no puede ser negativo.'],
    ['12,345', 'El monto puede tener hasta 2 decimales.'],
  ])('shows an error for the amount %j and does not save', async (amount, message) => {
    const { user, dialog } = await openDialog()

    if (amount) await user.type(within(dialog).getByLabelText('Monto'), amount)
    await user.click(await within(dialog).findByRole('radio', { name: 'Alquiler' }))
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    const input = within(dialog).getByLabelText('Monto')
    expect(input).toHaveAccessibleDescription(message)
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveValue(amount)
    expect(fakeDb.movements()).toEqual([])
  })

  it('requires a category', async () => {
    const { user, dialog } = await openDialog()

    await user.type(within(dialog).getByLabelText('Monto'), '10')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    expect(categoryGroup(dialog)).toHaveAccessibleDescription('Elegí una categoría.')
    expect(fakeDb.movements()).toEqual([])
  })

  it('rejects a description longer than 100 characters', async () => {
    const { user, dialog } = await openDialog()

    await user.type(within(dialog).getByLabelText('Monto'), '10')
    await user.click(await within(dialog).findByRole('radio', { name: 'Alquiler' }))
    await user.type(within(dialog).getByLabelText('Descripción (opcional)'), 'a'.repeat(101))
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    expect(within(dialog).getByLabelText('Descripción (opcional)')).toHaveAccessibleDescription(
      'La descripción puede tener hasta 100 caracteres.',
    )
    expect(fakeDb.movements()).toEqual([])
  })

  it('clears the category when switching to the other kind', async () => {
    const { user, dialog } = await openDialog()

    await user.click(await within(dialog).findByRole('radio', { name: 'Alquiler' }))
    await user.click(within(dialog).getByRole('radio', { name: 'Ingreso' }))
    expect(within(categoryGroup(dialog)).queryByRole('radio', { checked: true })).toBeNull()

    await user.click(within(dialog).getByRole('radio', { name: 'Gasto' }))
    expect(within(dialog).getByRole('radio', { name: 'Alquiler' })).not.toBeChecked()
  })

  it('points to Categorías when there are no categories of that kind', async () => {
    fakeDb.reset({ categories: [{ name: 'Sueldo', kind: 'income' }], accounts })
    const { dialog } = await openDialog()

    expect(within(dialog).getByText(/No tenés categorías de gasto/)).toBeInTheDocument()
    expect(within(dialog).getByRole('link', { name: 'Crealas en Categorías' })).toHaveAttribute(
      'href',
      '/categorias',
    )
    expect(within(dialog).getByRole('button', { name: 'Guardar' })).toBeDisabled()
  })

  it('shows a save error and keeps the dialog open', async () => {
    fakeDb.movementsApi.createMovement.mockRejectedValueOnce(
      new MovementError('No se pudo guardar el movimiento. Revisá tu conexión y probá de nuevo.'),
    )
    const { user, dialog } = await openDialog()

    await user.type(within(dialog).getByLabelText('Monto'), '10')
    await user.click(await within(dialog).findByRole('radio', { name: 'Alquiler' }))
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'No se pudo guardar el movimiento.',
    )
    expect(within(dialog).getByLabelText('Monto')).toHaveValue('10')
  })

  it('closes without saving on Cancelar', async () => {
    const { user, dialog } = await openDialog()

    await user.type(within(dialog).getByLabelText('Monto'), '10')
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(fakeDb.movementsApi.createMovement).not.toHaveBeenCalled()
  })

  it('starts empty again after being reopened', async () => {
    const { user, dialog } = await openDialog()
    await user.type(within(dialog).getByLabelText('Monto'), '10')
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))

    await user.click(screen.getByRole('button', { name: 'Nuevo movimiento' }))

    const reopened = await screen.findByRole('dialog', { name: 'Nuevo movimiento' })
    expect(await within(reopened).findByLabelText('Monto')).toHaveValue('')
  })
})

describe('loading and failures (spec 023)', () => {
  const { listCategories } = fakeDb.categoriesApi
  const { listAccounts, lastUsedAccountId } = fakeDb.accountsApi
  const CATEGORIES_ERROR = 'No se pudieron cargar las categorías.'
  const ACCOUNTS_ERROR = 'No se pudieron cargar las cuentas.'
  const STALE =
    'No pudimos actualizar tus cuentas o categorías. Podés seguir con las que ya estaban.'
  const offline = () => new Error('offline')

  afterEach(() => {
    listCategories.mockRestore()
    listAccounts.mockRestore()
    lastUsedAccountId.mockRestore()
  })

  function open(monthly = false) {
    const user = userEvent.setup()
    const view = renderWithQuery(<MovementDialog monthly={monthly} open onOpenChange={() => {}} />)
    const dialog = screen.getByRole('dialog')
    return { user, dialog, ...view }
  }

  function expectNothingSaved() {
    expect(fakeDb.movementsApi.createMovement).not.toHaveBeenCalled()
    expect(fakeDb.movementsApi.updateMovement).not.toHaveBeenCalled()
    expect(schedule).not.toHaveBeenCalled()
  }

  it('says it is preparing the movement', () => {
    listAccounts.mockImplementationOnce(() => new Promise(() => {}))
    const { dialog } = open()

    expect(within(dialog).getByRole('status')).toHaveTextContent('Preparando el movimiento…')
  })

  it.each([
    ['categories', [CATEGORIES_ERROR]],
    ['accounts', [ACCOUNTS_ERROR]],
    ['both', [CATEGORIES_ERROR, ACCOUNTS_ERROR]],
  ])('retries what failed (%s) in the same dialog, without saving', async (source, messages) => {
    if (source !== 'accounts') listCategories.mockRejectedValueOnce(offline())
    if (source !== 'categories') listAccounts.mockRejectedValueOnce(offline())
    const { user, dialog } = open()

    const alert = await within(dialog).findByRole('alert')
    for (const message of [CATEGORIES_ERROR, ACCOUNTS_ERROR]) {
      if (messages.includes(message)) expect(alert).toHaveTextContent(message)
      else expect(alert).not.toHaveTextContent(message)
    }
    await user.click(within(dialog).getByRole('button', { name: 'Reintentar' }))

    expect(await within(dialog).findByLabelText('Monto')).toBeInTheDocument()
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
    expect(listCategories).toHaveBeenCalledTimes(source === 'accounts' ? 1 : 2)
    expect(listAccounts).toHaveBeenCalledTimes(source === 'categories' ? 1 : 2)
    expectNothingSaved()
  })

  it.each(['categories', 'accounts'] as const)(
    'keeps the form and what was typed when updating %s fails',
    async (source) => {
      const { user, dialog, queryClient } = open()
      const amount = await within(dialog).findByLabelText('Monto')
      await user.type(amount, '123')
      const failing = source === 'categories' ? listCategories : listAccounts
      const other = source === 'categories' ? listAccounts : listCategories
      failing.mockRejectedValueOnce(offline())

      await act(() => queryClient.refetchQueries())

      expect(await within(dialog).findByText(STALE)).toHaveAttribute('role', 'status')
      expect(within(dialog).getByLabelText('Monto')).toBe(amount)
      expect(amount).toHaveValue('123')
      const retry = within(dialog).getByRole('button', { name: 'Reintentar' })
      expect(retry).toHaveAttribute('type', 'button')
      vi.mocked(failing).mockClear()
      vi.mocked(other).mockClear()

      await user.click(retry)

      await waitFor(() => expect(within(dialog).queryByText(STALE)).not.toBeInTheDocument())
      expect(failing).toHaveBeenCalledTimes(1)
      expect(other).not.toHaveBeenCalled()
      expect(within(dialog).getByLabelText('Monto')).toBe(amount)
      expect(amount).toHaveValue('123')
      expectNothingSaved()
    },
  )

  it('saves with the data it already had when an update fails', async () => {
    const { user, dialog, queryClient } = open()
    await user.type(await within(dialog).findByLabelText('Monto'), '10')
    listCategories.mockRejectedValue(offline())
    listAccounts.mockRejectedValue(offline())
    await act(() => queryClient.refetchQueries())
    await within(dialog).findByText(STALE)

    await user.click(within(dialog).getByRole('radio', { name: 'Alquiler' }))
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(fakeDb.movements()).toHaveLength(1))
  })

  it('stays mounted while a failed last used account is asked again', async () => {
    lastUsedAccountId.mockRejectedValueOnce(offline())
    const { user, dialog, queryClient } = open()
    const amount = await within(dialog).findByLabelText('Monto')
    await user.type(amount, '123')
    await user.selectOptions(within(dialog).getByLabelText('Cuenta'), 'Efectivo')
    lastUsedAccountId.mockImplementationOnce(() => new Promise(() => {}))

    act(() => {
      void queryClient.refetchQueries()
    })
    await waitFor(() => expect(lastUsedAccountId).toHaveBeenCalledTimes(2))

    expect(within(dialog).getByLabelText('Monto')).toBe(amount)
    expect(amount).toHaveValue('123')
    expect(within(dialog).getByLabelText('Cuenta')).toHaveDisplayValue('Efectivo')
  })

  it('retries while scheduling a fixed movement, without scheduling it', async () => {
    listCategories.mockRejectedValueOnce(offline())
    const { user, dialog } = open(true)

    await user.click(await within(dialog).findByRole('button', { name: 'Reintentar' }))

    expect(await within(dialog).findByRole('button', { name: 'Programar' })).toBeInTheDocument()
    expectNothingSaved()
  })

  it('retries while editing, without saving', async () => {
    fakeDb.reset({ categories, accounts, movements: [{ category: 'Alquiler', amount: 500 }] })
    listAccounts.mockRejectedValueOnce(offline())
    const user = userEvent.setup()
    renderWithQuery(
      <MovementDialog movement={fakeDb.movements()[0]} open onOpenChange={() => {}} />,
    )

    await user.click(await screen.findByRole('button', { name: 'Reintentar' }))

    expect(await screen.findByLabelText('Monto')).toHaveValue('5')
    expectNothingSaved()
  })
})
