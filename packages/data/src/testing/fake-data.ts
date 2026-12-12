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
  type Account,
  type AccountInput,
  type Category,
  type CategoryInput,
  type CategoryKind,
  type Currency,
  type Month,
  type Movement,
  type MovementInput,
  type Transfer,
  type TransferInput,
} from '@chanchito/core'
import type { AccountsApi } from '../accounts/api'
import { ACCOUNT_SAVE_ERROR, AccountError, duplicateAccountNameError } from '../accounts/errors'
import type { CategoriesApi } from '../categories/api'
import { CategoryError, duplicateNameError } from '../categories/errors'
import type { MovementsApi } from '../movements/api'
import { MovementError } from '../movements/errors'
import type { TransfersApi } from '../transfers/api'
import { TransferError } from '../transfers/errors'

type MovementRow = MovementInput & { id: string; createdAt: string }
type TransferRow = TransferInput & { id: string; createdAt: string }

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

export type FakeDataSeed = {
  categories?: (CategoryInput & { archived?: boolean })[]
  accounts?: FakeAccountSeed[]
  movements?: FakeMovementSeed[]
  transfers?: FakeTransferSeed[]
}

const DEFAULT_ACCOUNT_NAMES: Record<Currency, string> = {
  ARS: 'Cuenta en pesos',
  USD: 'Cuenta en dólares',
}

const MOVEMENT_REFERENCE_ERROR =
  'La categoría o la cuenta elegida ya no existe, o la cuenta es de otra moneda. Elegí otra.'

/**
 * In-memory stand-in for the categories, accounts, movements and transfers data layer, with the
 * same rules and messages as the database: normalized and unique names, movements need an existing
 * category and an account of their currency, transfers go between two accounts of the same
 * currency, and categories or accounts in use are archived instead of deleted. Offline, every call
 * fails like the real one does without a connection. For screen tests in any runner (it doesn't
 * use mocks).
 */
export function createFakeData() {
  let categories: Category[] = []
  let accounts: Account[] = []
  let movements: MovementRow[] = []
  let transfers: TransferRow[] = []
  let offline = false
  let nextId = 1
  let clock = 0

  const newId = () => `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}`
  const tick = () => {
    clock += 1
    return `2026-01-01T00:${String(Math.floor(clock / 60)).padStart(2, '0')}:${String(clock % 60).padStart(2, '0')}Z`
  }

  const online = (error: Error) => {
    if (offline) throw error
  }

  const parseWith =
    (ErrorClass: new (message: string) => Error) =>
    <T>(
      result:
        { success: true; data: T } | { success: false; error: { issues: { message: string }[] } },
    ) => {
      if (!result.success) throw new ErrorClass(result.error.issues[0]?.message ?? 'Inválido')
      return result.data
    }
  const parse = parseWith(CategoryError)
  const parseAccount = parseWith(AccountError)

  // Categories ------------------------------------------------------------------------------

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

  // Accounts --------------------------------------------------------------------------------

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

  const defaultAccount = (currency: Currency): Account =>
    accounts.find((a) => a.name === DEFAULT_ACCOUNT_NAMES[currency] && a.currency === currency) ??
    insertAccount({
      name: DEFAULT_ACCOUNT_NAMES[currency],
      emoji: 'bank',
      currency,
      initialBalance: { amount: 0, currency },
    })

  const accountInUse = (id: string) =>
    movements.some((m) => m.accountId === id) ||
    transfers.some((t) => t.fromAccountId === id || t.toAccountId === id)

  // Movements -------------------------------------------------------------------------------

  const assertMovementReferences = (input: MovementInput) => {
    const account = accounts.find((a) => a.id === input.accountId)
    if (
      !categories.some((c) => c.id === input.categoryId) ||
      !account ||
      account.currency !== input.amount.currency
    ) {
      throw new MovementError(MOVEMENT_REFERENCE_ERROR)
    }
  }

  const insertMovement = (input: MovementInput): MovementRow => {
    assertMovementReferences(input)
    const row = { ...input, amount: { ...input.amount }, id: newId(), createdAt: tick() }
    movements.push(row)
    return row
  }

  const accountRef = (id: string) => {
    const account = accounts.find((a) => a.id === id)
    if (!account) throw new Error(`Unknown account ${id}`)
    return { id: account.id, name: account.name, emoji: account.emoji, archived: account.archived }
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

  // Transfers -------------------------------------------------------------------------------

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

  // APIs ------------------------------------------------------------------------------------

  const saveError = () =>
    new MovementError('No se pudo guardar el movimiento. Revisá tu conexión y probá de nuevo.')

  const inMonth = (month: Month) => {
    const { from, to } = monthRange(month)
    return (date: string) => date >= from && date < to
  }

  const movementsApi: MovementsApi = {
    listMovements: async (month: Month) => {
      online(new MovementError('No se pudieron cargar los movimientos.'))
      const within = inMonth(month)
      return movements.filter((m) => within(m.occurredOn)).map(toMovement)
    },
    createMovement: async (input) => {
      online(saveError())
      return toMovement(insertMovement(input))
    },
    updateMovement: async (id, input) => {
      online(saveError())
      assertMovementReferences(input)
      movements = movements.map((m) =>
        m.id === id ? { ...m, ...input, amount: { ...input.amount } } : m,
      )
      const updated = movements.find((m) => m.id === id)
      if (!updated) throw saveError()
      return toMovement(updated)
    },
    deleteMovement: async (id) => {
      online(new MovementError('No se pudo eliminar el movimiento. Probá de nuevo.'))
      movements = movements.filter((m) => m.id !== id)
    },
  }

  const transferSaveError = () =>
    new TransferError('No se pudo guardar la transferencia. Revisá tu conexión y probá de nuevo.')

  const transfersApi: TransfersApi = {
    listTransfers: async (month: Month) => {
      online(new TransferError('No se pudieron cargar las transferencias.'))
      const within = inMonth(month)
      return transfers.filter((t) => within(t.occurredOn)).map(toTransfer)
    },
    createTransfer: async (input) => {
      online(transferSaveError())
      return toTransfer(insertTransfer(input))
    },
    updateTransfer: async (id, input) => {
      online(transferSaveError())
      assertTransferReferences(input)
      transfers = transfers.map((t) =>
        t.id === id ? { ...t, ...input, amount: { ...input.amount } } : t,
      )
      const updated = transfers.find((t) => t.id === id)
      if (!updated) throw transferSaveError()
      return toTransfer(updated)
    },
    deleteTransfer: async (id) => {
      online(new TransferError('No se pudo eliminar la transferencia. Probá de nuevo.'))
      transfers = transfers.filter((t) => t.id !== id)
    },
  }

  const accountsApi: AccountsApi = {
    listAccounts: async () => {
      online(new AccountError('No se pudieron cargar las cuentas.'))
      return accounts.map((a) => ({ ...a, initialBalance: { ...a.initialBalance } }))
    },
    listAccountFlows: async () => {
      online(new AccountError('No se pudieron calcular los saldos.'))
      return {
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
      }
    },
    lastUsedAccountId: async () => {
      online(new AccountError('No se pudieron cargar las cuentas.'))
      return (
        [...movements].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]?.accountId ?? null
      )
    },
    createAccount: async (input) => {
      online(new AccountError(ACCOUNT_SAVE_ERROR))
      const parsed = parseAccount(AccountInputSchema.safeParse(input))
      return { ...insertAccount(parsed) }
    },
    updateAccount: async (account, changes) => {
      online(new AccountError(ACCOUNT_SAVE_ERROR))
      const name = parseAccount(AccountNameSchema.safeParse(changes.name))
      const emoji = parseAccount(AccountEmojiSchema.safeParse(changes.emoji))
      if (changes.initialBalance.currency !== account.currency) {
        throw new AccountError(ACCOUNT_SAVE_ERROR)
      }
      assertUniqueAccount(name, account.currency, account.id)
      const updated = { ...account, name, emoji, initialBalance: { ...changes.initialBalance } }
      accounts = accounts.map((a) => (a.id === account.id ? updated : a))
      return { ...updated }
    },
    deleteAccount: async (account) => {
      online(new AccountError('No se pudo eliminar la cuenta. Probá de nuevo.'))
      if (!accountInUse(account.id)) {
        accounts = accounts.filter((a) => a.id !== account.id)
        return 'deleted'
      }
      if (account.archived) {
        throw new AccountError(`«${account.name}» tiene movimientos, así que no se puede eliminar.`)
      }
      accounts = accounts.map((a) => (a.id === account.id ? { ...a, archived: true } : a))
      return 'archived'
    },
    restoreAccount: async (account) => {
      online(new AccountError('No se pudo restaurar la cuenta. Probá de nuevo.'))
      accounts = accounts.map((a) => (a.id === account.id ? { ...a, archived: false } : a))
      return { ...account, archived: false }
    },
  }

  const categoriesApi: CategoriesApi = {
    listCategories: async () => {
      online(new CategoryError('No se pudieron cargar las categorías.'))
      return categories.map((c) => ({ ...c }))
    },
    createCategory: async (input) => {
      online(new CategoryError('No se pudo guardar. Revisá tu conexión y probá de nuevo.'))
      return insertCategory(parse(CategoryInputSchema.safeParse(input)))
    },
    updateCategory: async (category, changes) => {
      online(new CategoryError('No se pudo guardar. Revisá tu conexión y probá de nuevo.'))
      const name = parse(CategoryNameSchema.safeParse(changes.name))
      const emoji = parse(CategoryEmojiSchema.safeParse(changes.emoji))
      assertUnique(name, category.kind, category.id)
      categories = categories.map((c) => (c.id === category.id ? { ...c, name, emoji } : c))
      return { ...category, name, emoji }
    },
    deleteCategory: async (category) => {
      online(new CategoryError('No se pudo eliminar la categoría. Probá de nuevo.'))
      if (!movements.some((m) => m.categoryId === category.id)) {
        categories = categories.filter((c) => c.id !== category.id)
        return 'deleted'
      }
      if (category.archived) {
        throw new CategoryError(
          `«${category.name}» tiene movimientos, así que no se puede eliminar.`,
        )
      }
      categories = categories.map((c) => (c.id === category.id ? { ...c, archived: true } : c))
      return 'archived'
    },
    restoreCategory: async (category) => {
      online(new CategoryError('No se pudo restaurar la categoría. Probá de nuevo.'))
      categories = categories.map((c) => (c.id === category.id ? { ...c, archived: false } : c))
      return { ...category, archived: false }
    },
    createSuggestedCategories: async (existing) => {
      online(new CategoryError('No se pudieron crear las categorías sugeridas. Probá de nuevo.'))
      missingSuggestedCategories(existing).forEach((input) => insertCategory(input))
    },
  }

  const seededAccount = (name: string) => {
    const account = accounts.find((a) => a.name === name)
    if (!account) throw new Error(`Unknown account in seed: ${name}`)
    return account
  }

  return {
    reset(seed: FakeDataSeed = {}) {
      categories = []
      accounts = []
      movements = []
      transfers = []
      offline = false
      nextId = 1
      clock = 0
      for (const { archived, ...input } of seed.categories ?? []) insertCategory(input, archived)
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
    },
    /** Without a connection every call fails, until it's set back to false. */
    setOffline(value: boolean) {
      offline = value
    },
    categories: () => categories.map((c) => ({ ...c })),
    accounts: () => accounts.map((a) => ({ ...a, initialBalance: { ...a.initialBalance } })),
    movements: () => movements.map(toMovement),
    transfers: () => transfers.map(toTransfer),
    categoriesApi,
    accountsApi,
    movementsApi,
    transfersApi,
  }
}

export type FakeData = ReturnType<typeof createFakeData>
