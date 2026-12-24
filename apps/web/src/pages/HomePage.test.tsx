import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NewMovementButton } from '@/features/movements/NewMovementButton'
import { fakeDb, type FakeSeed } from '@/test/fake-db'
import { disableMotion, enableMotion } from '@/test/motion'
import { renderWithQuery } from '@/test/render-with-query'
import { HomePage } from './HomePage'

vi.mock(
  '@/features/categories/api',
  async () => (await import('@/test/fake-db')).fakeDb.categoriesApi,
)
vi.mock(
  '@/features/movements/api',
  async () => (await import('@/test/fake-db')).fakeDb.movementsApi,
)
vi.mock('@/features/savings/api', async () => (await import('@/test/fake-db')).fakeDb.savingsApi)
vi.mock(
  '@/features/investments/api',
  async () => (await import('@/test/fake-db')).fakeDb.investmentsApi,
)
vi.mock('@/features/budgets/api', async () => (await import('@/test/fake-db')).fakeDb.budgetsApi)
vi.mock('@/features/accounts/api', async () => (await import('@/test/fake-db')).fakeDb.accountsApi)
vi.mock(
  '@/features/transfers/api',
  async () => (await import('@/test/fake-db')).fakeDb.transfersApi,
)

const seed: FakeSeed = {
  categories: [
    { name: 'Supermercado', kind: 'expense', emoji: 'shopping_cart' },
    { name: 'Sueldo', kind: 'income', emoji: 'briefcase' },
  ],
  movements: [
    { category: 'Supermercado', amount: 100000, occurredOn: '2026-10-07', description: 'Coto' },
    { category: 'Sueldo', amount: 300000, occurredOn: '2026-10-01' },
    { category: 'Supermercado', amount: 99900, occurredOn: '2026-09-30' },
    { category: 'Sueldo', amount: 50000, currency: 'USD', occurredOn: '2026-10-02' },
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

const CALCULATING = 'Calculando lo que te queda…'

/** The figures of the month, by their labels. */
async function figures() {
  await screen.findByText('Te queda')
  await vi.waitFor(() => expect(screen.queryByText(CALCULATING)).not.toBeInTheDocument())
  const terms = screen.getAllByRole('term').map((t) => t.textContent)
  const values = screen.getAllByRole('definition').map((d) => d.textContent)
  const byTerm = Object.fromEntries(terms.map((t, i) => [t, values[i]]))
  return {
    result: byTerm['Te queda'],
    Ingresos: byTerm.Ingresos,
    Gastos: byTerm.Gastos,
    ...(byTerm.Estado ? { Estado: byTerm.Estado } : {}),
  }
}

function latest(month = 'octubre 2026') {
  return within(screen.getByRole('list', { name: `Últimos movimientos de ${month}` })).getAllByRole(
    'listitem',
  )
}

describe('HomePage', () => {
  it("shows the current month's result in pesos, ignoring other months", async () => {
    renderWithQuery(<HomePage />)

    expect(screen.getByRole('heading', { name: 'Octubre 2026' })).toBeInTheDocument()
    expect(await figures()).toEqual({
      result: '+$ 2.000,00',
      Ingresos: '$ 3.000,00',
      Gastos: '$ 1.000,00',
      Estado: 'Vas bien',
    })
  })

  it('switches to dollars without mixing currencies', async () => {
    renderWithQuery(<HomePage />)
    const user = userEvent.setup()
    await figures()

    await user.click(screen.getByRole('radio', { name: 'USD' }))

    expect(screen.getByRole('radio', { name: 'USD' })).toHaveAttribute('aria-checked', 'true')
    expect(await figures()).toEqual({
      result: '+US$ 500,00',
      Ingresos: 'US$ 500,00',
      Gastos: 'US$ 0,00',
      Estado: 'Vas bien',
    })
  })

  it('shows a negative result when expenses exceed income', async () => {
    fakeDb.reset({
      ...seed,
      movements: [{ category: 'Supermercado', amount: 5000, occurredOn: '2026-10-02' }],
    })
    renderWithQuery(<HomePage />)

    expect((await figures()).result).toBe('-$ 50,00')
  })

  it("lists the month's latest movements, newest first, with their emoji", async () => {
    renderWithQuery(<HomePage />)
    await figures()

    const items = await vi.waitFor(() => latest())
    expect(items.map((li) => li.textContent)).toEqual([
      'Supermercado07/10/2026 · Coto-$ 1.000,00',
      'Sueldo02/10/2026+US$ 500,00',
      'Sueldo01/10/2026+$ 3.000,00',
    ])
    expect(items[0]?.querySelector('img')).toHaveAttribute('src', '/emoji/shopping_cart.webp')
  })

  it('shows at most 6 movements', async () => {
    fakeDb.reset({
      ...seed,
      movements: Array.from({ length: 8 }, (_, i) => ({
        category: 'Supermercado',
        amount: 100 + i,
        occurredOn: `2026-10-0${i + 1}`,
      })),
    })
    renderWithQuery(<HomePage />)

    expect(await vi.waitFor(() => latest())).toHaveLength(6)
  })

  it('links to the balance and to every movement of the month', async () => {
    renderWithQuery(<HomePage />, { route: '/?mes=2026-09' })

    expect(await screen.findByRole('link', { name: 'Ver balance' })).toHaveAttribute(
      'href',
      '/balance?mes=2026-09',
    )
    expect(screen.getByRole('link', { name: 'Ver todos' })).toHaveAttribute(
      'href',
      '/movimientos?mes=2026-09',
    )
  })

  it('moves between months', async () => {
    const { router } = renderWithQuery(<HomePage />)
    const user = userEvent.setup()
    await figures()

    await user.click(screen.getByRole('button', { name: 'Mes anterior' }))

    expect(router.state.location.search).toBe('?mes=2026-09')
    expect((await figures()).Gastos).toBe('$ 999,00')
  })

  it('offers to add the first movement in an empty month', async () => {
    renderWithQuery(<HomePage />, { route: '/?mes=2026-03' })
    const user = userEvent.setup()

    expect(
      await screen.findByText('Arranquemos marzo: todavía no cargaste nada.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('radiogroup', { name: 'Moneda' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cargar el primero' }))

    expect(await screen.findByRole('dialog', { name: 'Nuevo movimiento' })).toBeInTheDocument()
  })

  it('updates right after saving a movement', async () => {
    renderWithQuery(
      <>
        <NewMovementButton />
        <HomePage />
      </>,
    )
    const user = userEvent.setup()
    await figures()

    await user.click(screen.getByRole('button', { name: 'Nuevo movimiento' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(await within(dialog).findByLabelText('Monto'), '500')
    await user.selectOptions(within(dialog).getByLabelText('Cuenta'), 'Cuenta en pesos')
    await user.click(await within(dialog).findByRole('radio', { name: 'Supermercado' }))
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    await vi.waitFor(async () => expect((await figures()).Gastos).toBe('$ 1.500,00'))
    expect(latest()).toHaveLength(4)
  })

  it('shows an error instead of a wrong total when the sum is too large', async () => {
    fakeDb.reset({
      ...seed,
      movements: [
        { category: 'Sueldo', amount: Number.MAX_SAFE_INTEGER, occurredOn: '2026-10-01' },
        { category: 'Sueldo', amount: 1, occurredOn: '2026-10-02' },
      ],
    })
    renderWithQuery(<HomePage />)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudo calcular el balance del mes.',
    )
  })

  it('retries after an error loading the movements', async () => {
    fakeDb.movementsApi.listMovements.mockRejectedValue(new Error('offline'))
    renderWithQuery(<HomePage />)
    const user = userEvent.setup()

    await vi.waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2))
    expect(screen.getByText('No se pudieron cargar los movimientos.')).toBeInTheDocument()
    fakeDb.movementsApi.listMovements.mockRestore()
    fakeDb.reset(seed)
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))

    expect((await figures()).Ingresos).toBe('$ 3.000,00')
  })

  describe('mood (spec 008)', () => {
    const mood = () => screen.getByRole('region', { name: 'Cómo viene el mes' })

    it('greets for the time of day and says how the month is going', async () => {
      renderWithQuery(<HomePage />)

      expect((await figures()).Estado).toBe('Vas bien')
      expect(mood()).toHaveTextContent('Buenas tardes')
      expect(mood()).toHaveTextContent('¡Vas bárbaro! Este mes te sobran $ 2.000.')
    })

    it('names the budget that went over and shows it first among the budgets', async () => {
      fakeDb.reset({
        categories: [
          ...(seed.categories ?? []),
          { name: 'Salidas', kind: 'expense', emoji: 'clinking_beer_mugs' },
          { name: 'Transporte', kind: 'expense', emoji: 'bus' },
          { name: 'Farmacia', kind: 'expense', emoji: 'pill' },
        ],
        movements: [
          ...(seed.movements ?? []),
          { category: 'Salidas', amount: 8500, occurredOn: '2026-10-03' },
          { category: 'Transporte', amount: 1000, occurredOn: '2026-10-04' },
        ],
        budgets: [
          { category: 'Transporte', amount: 10000, month: '2026-10' }, // 10%
          { category: 'Salidas', amount: 10000, month: '2026-10' }, // 85%
          { category: 'Supermercado', amount: 50000, month: '2026-10' }, // 200%
          { category: 'Farmacia', amount: 10000, month: '2026-10' }, // 0%
        ],
      })
      renderWithQuery(<HomePage />)

      expect((await figures()).Estado).toBe('Te pasaste')
      expect(mood()).toHaveTextContent(
        'Te pasaste en Supermercado. Tranqui, todavía queda mes para acomodarlo.',
      )
      const glance = await screen.findByRole('list', {
        name: 'Presupuestos que más atención necesitan',
      })
      const names = within(glance)
        .getAllByRole('listitem')
        .map((li) => li.querySelector('.truncate')?.textContent)
      expect(names).toEqual(['Supermercado', 'Salidas', 'Transporte'])
      expect(screen.getByRole('link', { name: 'Ver todos los presupuestos' })).toHaveAttribute(
        'href',
        '/presupuestos?mes=2026-10',
      )
    })

    it('says when more went out than came in', async () => {
      fakeDb.reset({
        ...seed,
        movements: [{ category: 'Supermercado', amount: 5000, occurredOn: '2026-10-02' }],
      })
      renderWithQuery(<HomePage />)

      expect((await figures()).Estado).toBe('Te pasaste')
      expect(mood()).toHaveTextContent('Este mes salió más de lo que entró.')
    })

    it('stays neutral in a currency without movements', async () => {
      fakeDb.reset({
        ...seed,
        movements: [{ category: 'Sueldo', amount: 300000, occurredOn: '2026-10-01' }],
      })
      renderWithQuery(<HomePage />)
      const user = userEvent.setup()
      await figures()

      await user.click(screen.getByRole('radio', { name: 'USD' }))

      expect(mood()).toHaveTextContent('Este mes no hay movimientos en dólares.')
      expect((await figures()).Estado).toBeUndefined()
    })

    it('counts what was saved this month (spec 009)', async () => {
      fakeDb.reset({
        ...seed,
        goals: [{ name: 'Celular nuevo' }],
        contributions: [{ goal: 'Celular nuevo', amount: 80000, occurredOn: '2026-10-10' }],
      })
      renderWithQuery(<HomePage />)

      await vi.waitFor(() =>
        expect(mood()).toHaveTextContent('¡Vas bárbaro! Ahorraste $ 800 y te sobran $ 1.200.'),
      )
      const saved = screen.getByText('Ahorraste', { selector: 'dt' })
      expect(saved.nextElementSibling).toHaveTextContent('$ 800,00')
      // What's left is the main figure, the result goes below (spec 012)
      expect((await figures()).result).toBe('+$ 1.200,00')
      expect(screen.getByText(/Resultado sin contar ahorro e inversión/)).toHaveTextContent(
        'Resultado sin contar ahorro e inversión: +$ 2.000,00',
      )
    })

    it('counts what was invested this month too (spec 010)', async () => {
      fakeDb.reset({
        ...seed,
        goals: [{ name: 'Celular nuevo' }],
        contributions: [{ goal: 'Celular nuevo', amount: 80000, occurredOn: '2026-10-10' }],
        purchases: [{ quantity: 100000, cost: 50000, occurredOn: '2026-10-12' }],
      })
      renderWithQuery(<HomePage />)

      await vi.waitFor(() =>
        expect(mood()).toHaveTextContent(
          '¡Vas bárbaro! Ahorraste $ 800 e invertiste $ 500, y te sobran $ 700.',
        ),
      )
      const invested = screen.getByText('Invertiste', { selector: 'dt' })
      expect(invested.nextElementSibling).toHaveTextContent('$ 500,00')
    })

    it("counts this week's weekly budgets in the current month (spec 013)", async () => {
      fakeDb.reset({
        ...seed,
        weeklyBudgets: [{ category: 'Supermercado', amount: 4000 }],
        movements: [
          ...(seed.movements ?? []),
          { category: 'Supermercado', amount: 5000, occurredOn: '2026-10-13' },
        ],
      })
      renderWithQuery(<HomePage />)

      await vi.waitFor(() =>
        expect(mood()).toHaveTextContent(
          'Te pasaste en Supermercado esta semana. Tranqui, el lunes arranca una nueva.',
        ),
      )
      const glance = await screen.findByRole('list', {
        name: 'Presupuestos que más atención necesitan',
      })
      expect(within(glance).getAllByRole('listitem')[0]).toHaveTextContent('Supermercadosemana')
    })

    it('leaves weekly budgets out of another month', async () => {
      fakeDb.reset({ ...seed, weeklyBudgets: [{ category: 'Supermercado', amount: 1 }] })
      renderWithQuery(<HomePage />, { route: '/?mes=2026-09' })

      await figures()
      expect(screen.queryByRole('heading', { name: 'Tus presupuestos' })).not.toBeInTheDocument()
    })

    it('does not show budgets when the month has none', async () => {
      renderWithQuery(<HomePage />)
      await figures()

      expect(screen.queryByRole('heading', { name: 'Tus presupuestos' })).not.toBeInTheDocument()
    })
  })
})

it('compares spending through the same day and switches tips with the currency', async () => {
  fakeDb.reset({
    ...seed,
    movements: [
      ...(seed.movements ?? []),
      { category: 'Supermercado', amount: 200000, occurredOn: '2026-09-01' },
    ],
  })
  renderWithQuery(<HomePage />)
  expect(await screen.findByText(/50% menos en Supermercado/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('radio', { name: 'USD' }))
  expect(screen.queryByText(/50% menos en Supermercado/)).not.toBeInTheDocument()
})

it('links directly to calendar and fixed payments even for an empty month', () => {
  fakeDb.reset({})
  renderWithQuery(<HomePage />)
  expect(screen.getByRole('link', { name: /Calendario financiero/ })).toHaveAttribute(
    'href',
    '/calendario',
  )
})

it('walks a new user through creating an account and suggested categories', async () => {
  fakeDb.reset({})
  const user = userEvent.setup()
  renderWithQuery(<HomePage />)
  await user.click(await screen.findByRole('button', { name: 'Crear mi primera cuenta' }))
  const dialog = within(await screen.findByRole('dialog', { name: 'Nueva cuenta' }))
  await user.type(dialog.getByLabelText('Nombre'), 'Efectivo')
  await user.click(dialog.getByRole('button', { name: 'Crear' }))
  await user.click(await screen.findByRole('button', { name: 'Crear categorías sugeridas' }))
  await vi.waitFor(() => expect(screen.queryByText('Elegí tus categorías')).not.toBeInTheDocument())
  expect(fakeDb.accounts()[0]?.name).toBe('Efectivo')
  expect(fakeDb.categories().length).toBeGreaterThan(0)
})

describe("what's left without savings or investments (spec 023)", () => {
  const listContributions = fakeDb.savingsApi.listContributions
  const listPurchases = fakeDb.investmentsApi.listPurchases
  const withBoth: FakeSeed = {
    ...seed,
    goals: [{ name: 'Viaje' }, { name: 'Fondo', savingCurrency: 'USD' }],
    contributions: [
      { goal: 'Viaje', amount: 80000, occurredOn: '2026-10-10' },
      { goal: 'Fondo', amount: 10000, occurredOn: '2026-10-10' },
    ],
    purchases: [{ quantity: 100000, cost: 50000, occurredOn: '2026-10-12' }],
  }

  beforeEach(() => fakeDb.reset(withBoth))
  afterEach(() => {
    listContributions.mockRestore()
    listPurchases.mockRestore()
    disableMotion()
  })

  /** The figure under a label of the month's panel. */
  const valueOf = (label: string) =>
    screen.getByText(label, { selector: 'dt' }).parentElement?.querySelector('dd')

  const greetingText = () => screen.getByRole('region', { name: 'Cómo viene el mes' })
  const COMPLETE = '¡Vas bárbaro! Ahorraste $ 800 e invertiste $ 500, y te sobran $ 700.'

  /** While a source is missing, no figure that would count without it (the chip stays). */
  function expectNoLeftovers() {
    expect(greetingText()).toHaveTextContent('Este mes entró más de lo que salió.')
    expect(document.body).not.toHaveTextContent(/te sobran/i)
    expect(screen.getByText('Vas bien')).toBeInTheDocument()
  }

  /** A request that answers when the test says so. */
  function hold<T>(mock: { mockImplementationOnce: (f: () => Promise<T>) => unknown }, data: T) {
    let answer = () => {}
    mock.mockImplementationOnce(() => new Promise((resolve) => (answer = () => resolve(data))))
    return () => act(async () => answer())
  }

  it.each(['savings', 'investments'] as const)('shows no amount while %s load', async (source) => {
    const answer =
      source === 'savings'
        ? hold(listContributions, await listContributions())
        : hold(listPurchases, await listPurchases())
    renderWithQuery(<HomePage />)

    expect(await screen.findByText(CALCULATING)).toHaveAttribute('role', 'status')
    expect(valueOf('Te queda')).toHaveTextContent(CALCULATING)
    expect(valueOf('Te queda')?.textContent).not.toMatch(/\d/)
    expect(valueOf('Ingresos')).toHaveTextContent('$ 3.000,00')
    expect(valueOf('Gastos')).toHaveTextContent('$ 1.000,00')
    expect(screen.queryByText(/sin contar ahorro e inversión/)).not.toBeInTheDocument()
    expectNoLeftovers()

    await answer()

    await vi.waitFor(() => expect(valueOf('Te queda')).toHaveTextContent('+$ 700,00'))
    expect(screen.queryByText(CALCULATING)).not.toBeInTheDocument()
    expect(greetingText()).toHaveTextContent(COMPLETE)
  })

  it('counts the final amount from zero, never from the incomplete one', async () => {
    enableMotion(0.001)
    const answer = hold(listPurchases, await listPurchases())
    renderWithQuery(<HomePage />)
    await screen.findByText(CALCULATING)

    await answer()

    await vi.waitFor(() => expect(screen.queryByText(CALCULATING)).not.toBeInTheDocument())
    // Barely started (less than a peso), not already near what's left or the month's result
    expect(valueOf('Te queda')).toHaveTextContent(/^\+?\$ 0,\d\d$/)
  })

  it.each([
    [
      'savings',
      'No pudimos cargar tus ahorros. Este resultado no descuenta ahorros ni inversiones.',
    ],
    [
      'investments',
      'No pudimos cargar tus inversiones. Este resultado no descuenta ahorros ni inversiones.',
    ],
    ['both', 'No pudimos cargar tus ahorros ni tus inversiones. Este resultado no los descuenta.'],
  ])("shows the month's result and says so when %s fail", async (source, message) => {
    if (source !== 'investments') listContributions.mockRejectedValue(new Error('offline'))
    if (source !== 'savings') listPurchases.mockRejectedValue(new Error('offline'))
    renderWithQuery(<HomePage />)

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(valueOf('Resultado del mes')).toHaveTextContent('+$ 2.000,00')
    expect(screen.queryByText('Te queda')).not.toBeInTheDocument()
    expect(screen.queryByText(/sin contar ahorro e inversión/)).not.toBeInTheDocument()
    expectNoLeftovers()

    await userEvent.click(screen.getByRole('radio', { name: 'USD' }))
    expectNoLeftovers()

    expect(valueOf('Resultado del mes')).toHaveTextContent('+US$ 500,00')
    expect(screen.getByRole('alert')).toHaveTextContent(message)
  })

  it.each(['savings', 'investments'] as const)(
    'asks again only for %s when retrying',
    async (source) => {
      const failing = source === 'savings' ? listContributions : listPurchases
      const other = source === 'savings' ? listPurchases : listContributions
      failing.mockRejectedValueOnce(new Error('offline'))
      renderWithQuery(<HomePage />)
      const alert = await screen.findByRole('alert')

      await userEvent.click(within(alert).getByRole('button', { name: 'Reintentar' }))

      await vi.waitFor(() => expect(valueOf('Te queda')).toHaveTextContent('+$ 700,00'))
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(greetingText()).toHaveTextContent(COMPLETE)
      expect(failing).toHaveBeenCalledTimes(2)
      expect(other).toHaveBeenCalledTimes(1)
    },
  )

  it('recovers both with one retry', async () => {
    listContributions.mockRejectedValueOnce(new Error('offline'))
    listPurchases.mockRejectedValueOnce(new Error('offline'))
    renderWithQuery(<HomePage />)
    const alert = await screen.findByRole('alert')

    await userEvent.click(within(alert).getByRole('button', { name: 'Reintentar' }))

    await vi.waitFor(() => expect(valueOf('Te queda')).toHaveTextContent('+$ 700,00'))
    expect(greetingText()).toHaveTextContent(COMPLETE)
    await userEvent.click(screen.getByRole('radio', { name: 'USD' }))
    expect(valueOf('Te queda')).toHaveTextContent('+US$ 400,00')
  })

  it('keeps counting with what it had when an update fails', async () => {
    const { queryClient } = renderWithQuery(<HomePage />)
    await vi.waitFor(() => expect(screen.getByText('Te queda')).toBeInTheDocument())
    await vi.waitFor(() => expect(valueOf('Te queda')).toHaveTextContent('+$ 700,00'))
    listContributions.mockRejectedValue(new Error('offline'))
    listPurchases.mockRejectedValue(new Error('offline'))

    await act(() => queryClient.refetchQueries())

    expect(valueOf('Te queda')).toHaveTextContent('+$ 700,00')
    expect(greetingText()).toHaveTextContent(COMPLETE)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('says income and expenses matched, without amounts, when the net is zero', async () => {
    fakeDb.reset({
      ...withBoth,
      movements: [
        { category: 'Supermercado', amount: 100000, occurredOn: '2026-10-07' },
        { category: 'Sueldo', amount: 100000, occurredOn: '2026-10-01' },
      ],
    })
    listContributions.mockRejectedValue(new Error('offline'))
    renderWithQuery(<HomePage />)

    await screen.findByRole('alert')
    expect(greetingText()).toHaveTextContent('Este mes entró lo mismo que salió.')
    expect(document.body).not.toHaveTextContent(/te sobran/i)
  })
})
