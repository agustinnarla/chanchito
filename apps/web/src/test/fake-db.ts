import {
  accountNameKey,
  AccountEmojiSchema,
  AccountInputSchema,
  AccountNameSchema,
  categoryNameKey,
  CategoryEmojiSchema,
  CategoryInputSchema,
  CategoryNameSchema,
  missingSuggestedCategories,
  monthRange,
  type Budget,
  type Accent,
  type BudgetInput,
  type Contribution,
  type CryptoPurchase,
  type CryptoPurchaseInput,
  type WeeklyBudget,
  type WeeklyBudgetInput,
  type ContributionInput,
  type SavingsGoal,
  type SavingsGoalInput,
  type Category,
  type CategoryInput,
  type CategoryKind,
  type Currency,
  type Month,
  type Movement,
  type MovementInput,
  type Account,
  type AccountInput,
  type Transfer,
  type TransferInput,
} from '@chanchito/core'
import { vi } from 'vitest'
import { BudgetError } from '@/features/budgets/errors'
import {
  ACCOUNT_SAVE_ERROR,
  AccountError,
  type AccountChanges,
  CategoryError,
  duplicateAccountNameError,
  duplicateNameError,
  MovementError,
  TransferError,
} from '@chanchito/data'
import { InvestmentError } from '@/features/investments/errors'
import { SavingsError } from '@/features/savings/errors'

type MovementRow = MovementInput & { id: string; createdAt: string }
type TransferRow = TransferInput & { id: string; createdAt: string }
type BudgetRow = BudgetInput & { id: string }

export type FakeMovementSeed = {
  /** Name of a seeded category. */
  category: string
  /**
   * Name of a seeded account. Without one, the movement goes to "Cuenta en pesos" or
   * "Cuenta en dólares", created when missing (like the migration of spec 015).
   */
  account?: string
  amount?: number
  currency?: Currency
  occurredOn?: string
  description?: string | null
}

export type FakeAccountSeed = {
  name: string
  currency?: Currency
  emoji?: AccountInput['emoji']
  /** Cents. */
  initialBalance?: number
  archived?: boolean
}

export type FakeTransferSeed = {
  /** Names of seeded accounts. */
  from: string
  to: string
  amount?: number
  occurredOn?: string
  description?: string | null
}

export type FakeBudgetSeed = {
  /** Name of a seeded expense category. */
  category: string
  amount?: number
  currency?: Currency
  month?: Month
}

export type FakeGoalSeed = Partial<SavingsGoalInput> & { name: string; archived?: boolean }

export type FakeContributionSeed = {
  /** Name of a seeded goal. */
  goal: string
  amount: number
  occurredOn?: string
}

export type FakePurchaseSeed = Partial<Omit<CryptoPurchaseInput, 'cost'>> & {
  quantity: number
  /** Pesos paid, in cents. */
  cost: number
}

export type FakeSeed = {
  categories?: (CategoryInput & { archived?: boolean })[]
  accounts?: FakeAccountSeed[]
  movements?: FakeMovementSeed[]
  transfers?: FakeTransferSeed[]
  budgets?: FakeBudgetSeed[]
  goals?: FakeGoalSeed[]
  contributions?: FakeContributionSeed[]
  purchases?: FakePurchaseSeed[]
  /** The accent saved in the account; none by default. */
  accent?: Accent
  weeklyBudgets?: Omit<FakeBudgetSeed, 'month'>[]
}

/**
 * In-memory stand-in for the data layer (`features/*\/api.ts`) with the same rules as the
 * database: normalized and unique names, movements need an existing category and an account of
 * their currency, transfers go between two accounts of the same currency, categories and accounts
 * in use can't be deleted, budgets need an expense category and are unique per
 * category, month and currency, and deleting a category deletes its budgets. Savings goals have
 * unique names and contributions go in their goal's saving currency, never zero. Bitcoin purchases
 * need a positive quantity and cost.
 * One shared instance per test file, so the mocked APIs see the same data.
 */
function createFakeDb() {
  let categories: Category[] = []
  let accounts: Account[] = []
  let movements: MovementRow[] = []
  let transfers: TransferRow[] = []
  let budgets: BudgetRow[] = []
  let weeklyBudgets: (WeeklyBudgetInput & { id: string })[] = []
  let goals: SavingsGoal[] = []
  let contributions: Contribution[] = []
  let purchases: CryptoPurchase[] = []
  let accent: Accent | null = null
  let nextId = 1
  let clock = 0

  const newId = () => `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}`
  const tick = () => {
    clock += 1
    const minutes = String(Math.floor(clock / 60)).padStart(2, '0')
    return `2026-01-01T00:${minutes}:${String(clock % 60).padStart(2, '0')}Z`
  }

  const parse = <T>(
    result:
      { success: true; data: T } | { success: false; error: { issues: { message: string }[] } },
  ) => {
    if (!result.success) throw new CategoryError(result.error.issues[0]?.message ?? 'Inválido')
    return result.data
  }

  const assertUnique = (name: string, kind: CategoryKind, exceptId?: string) => {
    const clash = categories.find(
      (c) =>
        c.id !== exceptId && c.kind === kind && categoryNameKey(c.name) === categoryNameKey(name),
    )
    if (clash) throw duplicateNameError(kind, clash.archived)
  }

  const insertCategory = (input: CategoryInput, archived = false): Category => {
    assertUnique(input.name, input.kind)
    const category = {
      id: newId(),
      name: input.name,
      kind: input.kind,
      archived,
      emoji: input.emoji ?? 'package',
    }
    categories.push(category)
    return category
  }

  const assertUniqueAccount = (name: string, currency: Currency, exceptId?: string) => {
    const clash = accounts.find(
      (a) =>
        a.id !== exceptId &&
        a.currency === currency &&
        accountNameKey(a.name) === accountNameKey(name),
    )
    if (clash) throw duplicateAccountNameError(currency, clash.archived)
  }

  const insertAccount = (input: AccountInput, archived = false): Account => {
    assertUniqueAccount(input.name, input.currency)
    const account = { id: newId(), ...input, initialBalance: { ...input.initialBalance }, archived }
    accounts.push(account)
    return account
  }

  const DEFAULT_ACCOUNT_NAMES: Record<Currency, string> = {
    ARS: 'Cuenta en pesos',
    USD: 'Cuenta en dólares',
  }

  const defaultAccount = (currency: Currency): Account =>
    accounts.find((a) => a.name === DEFAULT_ACCOUNT_NAMES[currency] && a.currency === currency) ??
    insertAccount({
      name: DEFAULT_ACCOUNT_NAMES[currency],
      emoji: 'bank',
      currency,
      initialBalance: { amount: 0, currency },
    })

  const copyAccount = (a: Account): Account => ({ ...a, initialBalance: { ...a.initialBalance } })

  const accountRef = (id: string) => {
    const account = accounts.find((a) => a.id === id)
    if (!account) throw new Error(`Unknown account ${id}`)
    return { id: account.id, name: account.name, emoji: account.emoji, archived: account.archived }
  }

  const assertMovementReferences = (input: MovementInput) => {
    const account = accounts.find((a) => a.id === input.accountId)
    if (
      !categories.some((c) => c.id === input.categoryId) ||
      !account ||
      account.currency !== input.amount.currency
    ) {
      throw new MovementError(
        'La categoría o la cuenta elegida ya no existe, o la cuenta es de otra moneda. Elegí otra.',
      )
    }
  }

  const insertMovement = (input: MovementInput): MovementRow => {
    assertMovementReferences(input)
    const row = { ...input, amount: { ...input.amount }, id: newId(), createdAt: tick() }
    movements.push(row)
    return row
  }

  const toMovement = (row: MovementRow): Movement => {
    const category = categories.find((c) => c.id === row.categoryId)
    if (!category) throw new Error(`Movement ${row.id} has no category`)
    return {
      id: row.id,
      amount: { ...row.amount },
      occurredOn: row.occurredOn,
      description: row.description,
      createdAt: row.createdAt,
      category: { ...category },
      account: accountRef(row.accountId),
    }
  }

  const assertTransferReferences = (input: TransferInput) => {
    const from = accounts.find((a) => a.id === input.fromAccountId)
    const to = accounts.find((a) => a.id === input.toAccountId)
    if (
      !from ||
      !to ||
      from.currency !== input.amount.currency ||
      to.currency !== input.amount.currency
    ) {
      throw new TransferError(
        'Alguna de las cuentas ya no existe o no es de la misma moneda. Elegí otra.',
      )
    }
    if (from.id === to.id) {
      throw new TransferError(
        'Algún dato de la transferencia no es válido. Revisalo y probá de nuevo.',
      )
    }
  }

  const insertTransfer = (input: TransferInput): TransferRow => {
    assertTransferReferences(input)
    const row = { ...input, amount: { ...input.amount }, id: newId(), createdAt: tick() }
    transfers.push(row)
    return row
  }

  const toTransfer = (row: TransferRow): Transfer => ({
    id: row.id,
    from: accountRef(row.fromAccountId),
    to: accountRef(row.toAccountId),
    amount: { ...row.amount },
    occurredOn: row.occurredOn,
    description: row.description,
    createdAt: row.createdAt,
  })

  const accountInUse = (id: string) =>
    movements.some((m) => m.accountId === id) ||
    transfers.some((t) => t.fromAccountId === id || t.toAccountId === id)

  const parseAccount = <T>(
    result:
      { success: true; data: T } | { success: false; error: { issues: { message: string }[] } },
  ) => {
    if (!result.success) throw new AccountError(result.error.issues[0]?.message ?? 'Inválido')
    return result.data
  }

  const assertBudgetCanBeAdded = (input: BudgetInput, pending: BudgetInput[] = []) => {
    const category = categories.find((c) => c.id === input.categoryId)
    if (!category || category.kind !== 'expense') {
      throw new BudgetError('La categoría elegida ya no existe. Elegí otra.', 'category')
    }
    const sameKey = (b: BudgetInput) =>
      b.categoryId === input.categoryId &&
      b.month === input.month &&
      b.amount.currency === input.amount.currency
    if (budgets.some(sameKey) || pending.some(sameKey)) {
      throw new BudgetError(
        'Ya hay un presupuesto para esa categoría y moneda en este mes.',
        'duplicate',
      )
    }
  }

  const insertBudget = (input: BudgetInput): BudgetRow => {
    assertBudgetCanBeAdded(input)
    const row = { ...input, amount: { ...input.amount }, id: newId() }
    budgets.push(row)
    return row
  }

  const toBudget = (row: BudgetRow): Budget => {
    const category = categories.find((c) => c.id === row.categoryId)
    if (!category) throw new Error(`Budget ${row.id} has no category`)
    return {
      id: row.id,
      month: row.month,
      amount: { ...row.amount },
      category: {
        id: category.id,
        name: category.name,
        archived: category.archived,
        emoji: category.emoji,
      },
    }
  }

  const insertWeeklyBudget = (input: WeeklyBudgetInput) => {
    const category = categories.find((c) => c.id === input.categoryId)
    if (!category || category.kind !== 'expense') {
      throw new BudgetError('La categoría elegida ya no existe. Elegí otra.', 'category')
    }
    const clash = weeklyBudgets.some(
      (w) => w.categoryId === input.categoryId && w.amount.currency === input.amount.currency,
    )
    if (clash) {
      throw new BudgetError(
        'Ya hay un presupuesto semanal para esa categoría y moneda.',
        'duplicate',
      )
    }
    const row = { ...input, amount: { ...input.amount }, id: newId() }
    weeklyBudgets.push(row)
    return row
  }

  const toWeeklyBudget = (row: WeeklyBudgetInput & { id: string }): WeeklyBudget => {
    const category = categories.find((c) => c.id === row.categoryId)
    if (!category) throw new Error(`Weekly budget ${row.id} has no category`)
    return {
      id: row.id,
      amount: { ...row.amount },
      category: {
        id: category.id,
        name: category.name,
        archived: category.archived,
        emoji: category.emoji,
      },
    }
  }

  const budgetsApi = {
    listWeeklyBudgets: vi.fn(async () => weeklyBudgets.map(toWeeklyBudget)),
    createWeeklyBudget: vi.fn(async (input: WeeklyBudgetInput) =>
      toWeeklyBudget(insertWeeklyBudget(input)),
    ),
    updateWeeklyBudgetAmount: vi.fn(async (id: string, amount: WeeklyBudget['amount']) => {
      weeklyBudgets = weeklyBudgets.map((w) => (w.id === id ? { ...w, amount: { ...amount } } : w))
      const updated = weeklyBudgets.find((w) => w.id === id)
      if (!updated) throw new BudgetError('No se pudo guardar el presupuesto.')
      return toWeeklyBudget(updated)
    }),
    deleteWeeklyBudget: vi.fn(async (id: string) => {
      weeklyBudgets = weeklyBudgets.filter((w) => w.id !== id)
    }),
    listBudgets: vi.fn(async (month: Month) =>
      budgets.filter((b) => b.month === month).map(toBudget),
    ),
    createBudget: vi.fn(async (input: BudgetInput) => toBudget(insertBudget(input))),
    updateBudgetAmount: vi.fn(async (id: string, amount: Budget['amount']) => {
      budgets = budgets.map((b) => (b.id === id ? { ...b, amount: { ...amount } } : b))
      const updated = budgets.find((b) => b.id === id)
      if (!updated) throw new BudgetError('No se pudo guardar el presupuesto.')
      return toBudget(updated)
    }),
    deleteBudget: vi.fn(async (id: string) => {
      budgets = budgets.filter((b) => b.id !== id)
    }),
    copyBudgets: vi.fn(async (inputs: BudgetInput[]) => {
      // All or none, like a single insert.
      inputs.forEach((input, i) => {
        try {
          assertBudgetCanBeAdded(input, inputs.slice(0, i))
        } catch (error) {
          if (error instanceof BudgetError && error.reason === 'duplicate') {
            throw new BudgetError('Este mes ya tiene presupuestos. Recargá la página.', 'duplicate')
          }
          throw error
        }
      })
      inputs.forEach(insertBudget)
      return inputs.length
    }),
  }

  const goalKey = (name: string) => name.toLowerCase()

  const assertGoalNameFree = (name: string, exceptId?: string) => {
    if (goals.some((g) => g.id !== exceptId && goalKey(g.name) === goalKey(name))) {
      throw new SavingsError('Ya tenés una meta con ese nombre.', 'duplicate')
    }
  }

  const insertGoal = (input: SavingsGoalInput, archived = false): SavingsGoal => {
    assertGoalNameFree(input.name)
    const goal = { ...input, target: { ...input.target }, id: newId(), archived }
    goals.push(goal)
    return goal
  }

  const insertContribution = (input: ContributionInput): Contribution => {
    const goal = goals.find((g) => g.id === input.goalId)
    if (!goal || goal.savingCurrency !== input.amount.currency) {
      throw new SavingsError('La meta ya no existe. Recargá la página.', 'goal')
    }
    if (input.amount.amount === 0) {
      throw new SavingsError('El monto no es válido. Revisalo y probá de nuevo.')
    }
    const contribution = { ...input, amount: { ...input.amount }, id: newId() }
    contributions.push(contribution)
    return contribution
  }

  const copyGoal = (g: SavingsGoal) => ({ ...g, target: { ...g.target } })
  const copyContribution = (c: Contribution) => ({ ...c, amount: { ...c.amount } })

  const savingsApi = {
    listGoals: vi.fn(async () => goals.map(copyGoal)),
    createGoal: vi.fn(async (input: SavingsGoalInput) => copyGoal(insertGoal(input))),
    updateGoal: vi.fn(
      async (id: string, changes: Pick<SavingsGoalInput, 'name' | 'emoji' | 'target'>) => {
        assertGoalNameFree(changes.name, id)
        goals = goals.map((g) => (g.id === id ? { ...g, ...changes } : g))
        const updated = goals.find((g) => g.id === id)
        if (!updated) throw new SavingsError('No se pudo guardar la meta.')
        return copyGoal(updated)
      },
    ),
    setGoalArchived: vi.fn(async (id: string, archived: boolean) => {
      goals = goals.map((g) => (g.id === id ? { ...g, archived } : g))
      const updated = goals.find((g) => g.id === id)
      if (!updated) throw new SavingsError('No se pudo archivar la meta. Probá de nuevo.')
      return copyGoal(updated)
    }),
    deleteGoal: vi.fn(async (id: string) => {
      goals = goals.filter((g) => g.id !== id)
      contributions = contributions.filter((c) => c.goalId !== id)
    }),
    listContributions: vi.fn(async () =>
      [...contributions]
        .reverse()
        .sort((a, b) => b.occurredOn.localeCompare(a.occurredOn))
        .map(copyContribution),
    ),
    createContribution: vi.fn(async (input: ContributionInput) =>
      copyContribution(insertContribution(input)),
    ),
    updateContribution: vi.fn(
      async (id: string, changes: { amount: Contribution['amount']; occurredOn: string }) => {
        contributions = contributions.map((c) => (c.id === id ? { ...c, ...changes } : c))
        const updated = contributions.find((c) => c.id === id)
        if (!updated) throw new SavingsError('No se pudo guardar el aporte.')
        return copyContribution(updated)
      },
    ),
    deleteContribution: vi.fn(async (id: string) => {
      contributions = contributions.filter((c) => c.id !== id)
    }),
  }

  const insertPurchase = (input: CryptoPurchaseInput): CryptoPurchase => {
    if (input.quantity <= 0 || input.cost.amount <= 0) {
      throw new InvestmentError('Algún dato de la compra no es válido. Revisalo y probá de nuevo.')
    }
    const purchase = { ...input, cost: { ...input.cost }, id: newId() }
    purchases.push(purchase)
    return purchase
  }

  const copyPurchase = (p: CryptoPurchase) => ({ ...p, cost: { ...p.cost } })

  const investmentsApi = {
    listPurchases: vi.fn(async () =>
      [...purchases]
        .reverse()
        .sort((a, b) => b.occurredOn.localeCompare(a.occurredOn))
        .map(copyPurchase),
    ),
    createPurchase: vi.fn(async (input: CryptoPurchaseInput) =>
      copyPurchase(insertPurchase(input)),
    ),
    updatePurchase: vi.fn(async (id: string, input: CryptoPurchaseInput) => {
      // Like the database: the currency it was paid in can't change
      purchases = purchases.map((p) =>
        p.id === id
          ? { ...p, ...input, cost: { amount: input.cost.amount, currency: p.cost.currency } }
          : p,
      )
      const updated = purchases.find((p) => p.id === id)
      if (!updated) throw new InvestmentError('No se pudo guardar la compra.')
      return copyPurchase(updated)
    }),
    deletePurchase: vi.fn(async (id: string) => {
      purchases = purchases.filter((p) => p.id !== id)
    }),
  }

  const appearanceApi = {
    loadAccent: vi.fn(async () => accent),
    saveAccent: vi.fn(async (next: Accent) => {
      accent = next
    }),
  }

  const movementsApi = {
    listMovements: vi.fn(async (month: Month) => {
      const { from, to } = monthRange(month)
      return movements.filter((m) => m.occurredOn >= from && m.occurredOn < to).map(toMovement)
    }),
    createMovement: vi.fn(async (input: MovementInput) => toMovement(insertMovement(input))),
    updateMovement: vi.fn(async (id: string, input: MovementInput) => {
      assertMovementReferences(input)
      movements = movements.map((m) => (m.id === id ? { ...m, ...input } : m))
      const updated = movements.find((m) => m.id === id)
      if (!updated) throw new MovementError('No se pudo guardar el movimiento.')
      return toMovement(updated)
    }),
    deleteMovement: vi.fn(async (id: string) => {
      movements = movements.filter((m) => m.id !== id)
    }),
  }

  const inMonth = (month: Month) => {
    const { from, to } = monthRange(month)
    return (date: string) => date >= from && date < to
  }

  const accountsApi = {
    listAccounts: vi.fn(async () => accounts.map(copyAccount)),
    listAccountFlows: vi.fn(async () => ({
      movements: movements.map((m) => {
        const category = categories.find((c) => c.id === m.categoryId)
        if (!category) throw new Error(`Movement ${m.id} has no category`)
        return {
          accountId: m.accountId,
          kind: category.kind,
          amount: { ...m.amount },
          occurredOn: m.occurredOn,
        }
      }),
      transfers: transfers.map((t) => ({
        fromAccountId: t.fromAccountId,
        toAccountId: t.toAccountId,
        amount: { ...t.amount },
        occurredOn: t.occurredOn,
      })),
    })),
    lastUsedAccountId: vi.fn(
      async () =>
        [...movements].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]?.accountId ?? null,
    ),
    createAccount: vi.fn(async (input: AccountInput) =>
      copyAccount(insertAccount(parseAccount(AccountInputSchema.safeParse(input)))),
    ),
    updateAccount: vi.fn(async (account: Account, changes: AccountChanges) => {
      const name = parseAccount(AccountNameSchema.safeParse(changes.name))
      const emoji = parseAccount(AccountEmojiSchema.safeParse(changes.emoji))
      if (changes.initialBalance.currency !== account.currency) {
        throw new AccountError(ACCOUNT_SAVE_ERROR)
      }
      assertUniqueAccount(name, account.currency, account.id)
      const updated = { ...account, name, emoji, initialBalance: { ...changes.initialBalance } }
      accounts = accounts.map((a) => (a.id === account.id ? updated : a))
      return copyAccount(updated)
    }),
    deleteAccount: vi.fn(async (account: Account): Promise<'deleted' | 'archived'> => {
      if (!accountInUse(account.id)) {
        accounts = accounts.filter((a) => a.id !== account.id)
        return 'deleted'
      }
      if (account.archived) {
        throw new AccountError(`«${account.name}» tiene movimientos, así que no se puede eliminar.`)
      }
      accounts = accounts.map((a) => (a.id === account.id ? { ...a, archived: true } : a))
      return 'archived'
    }),
    restoreAccount: vi.fn(async (account: Account) => {
      accounts = accounts.map((a) => (a.id === account.id ? { ...a, archived: false } : a))
      return { ...copyAccount(account), archived: false }
    }),
  }

  const transfersApi = {
    listTransfers: vi.fn(async (month: Month) => {
      const within = inMonth(month)
      return transfers.filter((t) => within(t.occurredOn)).map(toTransfer)
    }),
    createTransfer: vi.fn(async (input: TransferInput) => toTransfer(insertTransfer(input))),
    updateTransfer: vi.fn(async (id: string, input: TransferInput) => {
      assertTransferReferences(input)
      transfers = transfers.map((t) =>
        t.id === id ? { ...t, ...input, amount: { ...input.amount } } : t,
      )
      const updated = transfers.find((t) => t.id === id)
      if (!updated) throw new TransferError('No se pudo guardar la transferencia.')
      return toTransfer(updated)
    }),
    deleteTransfer: vi.fn(async (id: string) => {
      transfers = transfers.filter((t) => t.id !== id)
    }),
  }

  const categoriesApi = {
    listCategories: vi.fn(async () => categories.map((c) => ({ ...c }))),
    createCategory: vi.fn(async (input: CategoryInput) =>
      insertCategory(parse(CategoryInputSchema.safeParse(input))),
    ),
    updateCategory: vi.fn(async (category: Category, changes: { name: string; emoji: string }) => {
      const name = parse(CategoryNameSchema.safeParse(changes.name))
      const emoji = parse(CategoryEmojiSchema.safeParse(changes.emoji))
      assertUnique(name, category.kind, category.id)
      categories = categories.map((c) => (c.id === category.id ? { ...c, name, emoji } : c))
      return { ...category, name, emoji }
    }),
    deleteCategory: vi.fn(async (category: Category): Promise<'deleted' | 'archived'> => {
      if (!movements.some((m) => m.categoryId === category.id)) {
        categories = categories.filter((c) => c.id !== category.id)
        budgets = budgets.filter((b) => b.categoryId !== category.id)
        weeklyBudgets = weeklyBudgets.filter((w) => w.categoryId !== category.id)
        return 'deleted'
      }
      if (category.archived) {
        throw new CategoryError(
          `«${category.name}» tiene movimientos, así que no se puede eliminar.`,
        )
      }
      categories = categories.map((c) => (c.id === category.id ? { ...c, archived: true } : c))
      return 'archived'
    }),
    restoreCategory: vi.fn(async (category: Category) => {
      categories = categories.map((c) => (c.id === category.id ? { ...c, archived: false } : c))
      return { ...category, archived: false }
    }),
    createSuggestedCategories: vi.fn(async (existing: Category[]) => {
      missingSuggestedCategories(existing).forEach((input) => insertCategory(input))
    }),
  }

  return {
    reset(seed: FakeSeed = {}) {
      categories = []
      accounts = []
      movements = []
      transfers = []
      budgets = []
      weeklyBudgets = []
      goals = []
      contributions = []
      purchases = []
      accent = seed.accent ?? null
      nextId = 1
      clock = 0
      for (const { archived, ...input } of seed.categories ?? []) insertCategory(input, archived)
      const seededAccount = (name: string) => {
        const account = accounts.find((a) => a.name === name)
        if (!account) throw new Error(`Unknown account in seed: ${name}`)
        return account
      }
      for (const a of seed.accounts ?? []) {
        const currency = a.currency ?? 'ARS'
        insertAccount(
          {
            name: a.name,
            emoji: a.emoji ?? 'bank',
            currency,
            initialBalance: { amount: a.initialBalance ?? 0, currency },
          },
          a.archived,
        )
      }
      for (const m of seed.movements ?? []) {
        const category = categories.find((c) => c.name === m.category)
        if (!category) throw new Error(`Unknown category in seed: ${m.category}`)
        const account = m.account ? seededAccount(m.account) : defaultAccount(m.currency ?? 'ARS')
        insertMovement({
          categoryId: category.id,
          accountId: account.id,
          amount: { amount: m.amount ?? 1000, currency: m.currency ?? account.currency },
          occurredOn: m.occurredOn ?? '2026-10-07',
          description: m.description ?? null,
        })
      }
      for (const t of seed.transfers ?? []) {
        const from = seededAccount(t.from)
        insertTransfer({
          fromAccountId: from.id,
          toAccountId: seededAccount(t.to).id,
          amount: { amount: t.amount ?? 1000, currency: from.currency },
          occurredOn: t.occurredOn ?? '2026-10-07',
          description: t.description ?? null,
        })
      }
      for (const b of seed.budgets ?? []) {
        const category = categories.find((c) => c.name === b.category && c.kind === 'expense')
        if (!category) throw new Error(`Unknown expense category in seed: ${b.category}`)
        insertBudget({
          categoryId: category.id,
          month: b.month ?? '2026-10',
          amount: { amount: b.amount ?? 1000, currency: b.currency ?? 'ARS' },
        })
      }
      for (const w of seed.weeklyBudgets ?? []) {
        const category = categories.find((c) => c.name === w.category && c.kind === 'expense')
        if (!category) throw new Error(`Unknown expense category in seed: ${w.category}`)
        insertWeeklyBudget({
          categoryId: category.id,
          amount: { amount: w.amount ?? 1000, currency: w.currency ?? 'ARS' },
        })
      }
      for (const { archived, ...g } of seed.goals ?? []) {
        insertGoal(
          {
            name: g.name,
            emoji: g.emoji ?? 'package',
            target: g.target ?? { amount: 80000, currency: 'USD' },
            savingCurrency: g.savingCurrency ?? 'ARS',
          },
          archived,
        )
      }
      for (const c of seed.contributions ?? []) {
        const goal = goals.find((g) => g.name === c.goal)
        if (!goal) throw new Error(`Unknown goal in seed: ${c.goal}`)
        insertContribution({
          goalId: goal.id,
          amount: { amount: c.amount, currency: goal.savingCurrency },
          occurredOn: c.occurredOn ?? '2026-10-07',
        })
      }
      for (const p of seed.purchases ?? []) {
        insertPurchase({
          quantity: p.quantity,
          cost: { amount: p.cost, currency: 'ARS' },
          platform: p.platform ?? 'Binance',
          occurredOn: p.occurredOn ?? '2026-10-07',
        })
      }
      vi.clearAllMocks()
    },
    categories: () => categories.map((c) => ({ ...c })),
    accounts: () => accounts.map(copyAccount),
    movements: () => movements.map(toMovement),
    transfers: () => transfers.map(toTransfer),
    budgets: () => budgets.map(toBudget),
    weeklyBudgets: () => weeklyBudgets.map(toWeeklyBudget),
    goals: () => goals.map(copyGoal),
    contributions: () => contributions.map(copyContribution),
    purchases: () => purchases.map(copyPurchase),
    accent: () => accent,
    categoriesApi,
    accountsApi,
    movementsApi,
    transfersApi,
    budgetsApi,
    savingsApi,
    investmentsApi,
    appearanceApi,
  }
}

export const fakeDb = createFakeDb()
