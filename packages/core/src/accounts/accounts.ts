import { compareCategoryNames, normalizeCategoryName } from '../categories/names'
import type { IsoDate } from '../dates'
import { addMoney, sumByCurrency, type Currency, type Money } from '../money'
import type { Account, AccountFlows } from './types'

/**
 * Comparison key for uniqueness: same as the database index `lower(name)`.
 * Ignores case but not accents.
 */
export function accountNameKey(name: string): string {
  return normalizeCategoryName(name).toLowerCase()
}

/** Returns a new list sorted alphabetically in Spanish, ignoring case and accents. */
export function sortAccounts<T extends { name: string }>(accounts: readonly T[]): T[] {
  return [...accounts].sort((a, b) => compareCategoryNames(a.name, b.name))
}

const negate = (money: Money): Money => ({ ...money, amount: -money.amount })

/**
 * Today's balance: the initial balance plus income, minus expenses, plus transfers coming in and
 * minus transfers going out. What is dated after `today` doesn't count yet. Never converts
 * between currencies.
 */
export function accountBalance(
  account: Pick<Account, 'id' | 'initialBalance'>,
  { movements, transfers }: AccountFlows,
  today: IsoDate,
): Money {
  let balance = account.initialBalance
  for (const m of movements) {
    if (m.accountId !== account.id || m.occurredOn > today) continue
    balance = addMoney(balance, m.kind === 'income' ? m.amount : negate(m.amount))
  }
  for (const t of transfers) {
    if (t.occurredOn > today) continue
    if (t.toAccountId === account.id) balance = addMoney(balance, t.amount)
    if (t.fromAccountId === account.id) balance = addMoney(balance, negate(t.amount))
  }
  return balance
}

/** The initial balance that makes today's balance equal to `current` ("Ajustar saldo"). */
export function initialBalanceFor(
  current: Money,
  account: Pick<Account, 'id' | 'initialBalance'>,
  flows: AccountFlows,
  today: IsoDate,
): Money {
  const balance = accountBalance(account, flows, today)
  const delta = addMoney(current, negate(balance))
  return addMoney(account.initialBalance, delta)
}

/** Total of the active accounts, per currency. Pesos and dollars are never added together. */
export function accountTotals(
  accounts: readonly Account[],
  flows: AccountFlows,
  today: IsoDate,
): Record<Currency, Money> {
  return sumByCurrency(
    accounts.filter((a) => !a.archived).map((a) => accountBalance(a, flows, today)),
  )
}

export type AccountGroups<T> = { ARS: T[]; USD: T[]; archived: T[] }

/** Active accounts by currency, and archived ones apart, each list in alphabetical order. */
export function groupAccountsByCurrency<T extends Pick<Account, 'name' | 'currency' | 'archived'>>(
  accounts: readonly T[],
): AccountGroups<T> {
  const sorted = sortAccounts(accounts)
  return {
    ARS: sorted.filter((a) => !a.archived && a.currency === 'ARS'),
    USD: sorted.filter((a) => !a.archived && a.currency === 'USD'),
    archived: sorted.filter((a) => a.archived),
  }
}

/**
 * The account a new movement starts with: the last movement's, if it is still active; otherwise
 * the first active one alphabetically. Empty when there are no active accounts.
 */
export function defaultAccountId(
  accounts: readonly Account[],
  lastUsedAccountId: string | null,
): string {
  const active = accounts.filter((a) => !a.archived)
  if (lastUsedAccountId && active.some((a) => a.id === lastUsedAccountId)) {
    return lastUsedAccountId
  }
  return sortAccounts(active)[0]?.id ?? ''
}
