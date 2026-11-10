import { formatDayLabel, monthOf, type IsoDate, type Month } from '../dates'
import type { CryptoPurchase } from '../investments'
import { formatMoney, type Currency } from '../money'
import {
  formatMovementAmount,
  sortMovements,
  type Movement,
  type MovementFilters,
} from '../movements'
import type { Contribution, SavingsGoal } from '../savings'
import { formatTransferAmount, type Transfer } from '../transfers'

type EntryGoal = Pick<SavingsGoal, 'id' | 'name' | 'emoji'>

/**
 * A row of the month's list: a movement, a transfer between accounts (spec 015), money put into
 * or out of a goal, or bitcoin (spec 012).
 */
export type MonthEntry =
  | { kind: 'movement'; date: IsoDate; movement: Movement }
  | { kind: 'transfer'; date: IsoDate; transfer: Transfer }
  | { kind: 'saving'; date: IsoDate; contribution: Contribution; goal: EntryGoal }
  | { kind: 'investment'; date: IsoDate; purchase: CryptoPurchase }

type MonthData = {
  movements: readonly Movement[]
  contributions: readonly Contribution[]
  goals: readonly EntryGoal[]
  purchases: readonly CryptoPurchase[]
  /** Optional: Inicio leaves them out. */
  transfers?: readonly Transfer[]
}

const ORDER: Record<MonthEntry['kind'], number> = {
  movement: 0,
  transfer: 1,
  saving: 2,
  investment: 3,
}

const newestFirst = <T extends { occurredOn: IsoDate; createdAt: string }>(list: readonly T[]) =>
  [...list].sort(
    (a, b) => b.occurredOn.localeCompare(a.occurredOn) || b.createdAt.localeCompare(a.createdAt),
  )

/**
 * Everything of `month`, newest day first. On the same day: movements (last created first),
 * then transfers, savings and investments. Contributions whose goal is gone are left out.
 */
export function monthEntries(
  { movements, contributions, goals, purchases, transfers = [] }: MonthData,
  month: Month,
): MonthEntry[] {
  const inMonth = (date: IsoDate) => monthOf(date) === month
  const entries: MonthEntry[] = [
    ...sortMovements(movements.filter((m) => inMonth(m.occurredOn))).map(
      (movement): MonthEntry => ({ kind: 'movement', date: movement.occurredOn, movement }),
    ),
    ...newestFirst(transfers.filter((t) => inMonth(t.occurredOn))).map((transfer): MonthEntry => ({
      kind: 'transfer',
      date: transfer.occurredOn,
      transfer,
    })),
    ...contributions
      .filter((c) => inMonth(c.occurredOn))
      .flatMap((contribution): MonthEntry[] => {
        const goal = goals.find((g) => g.id === contribution.goalId)
        return goal ? [{ kind: 'saving', date: contribution.occurredOn, contribution, goal }] : []
      }),
    ...purchases
      .filter((p) => inMonth(p.occurredOn))
      .map((purchase): MonthEntry => ({ kind: 'investment', date: purchase.occurredOn, purchase })),
  ]
  // Stable: keeps the movements' own order within a day and kind
  return entries.sort((a, b) => b.date.localeCompare(a.date) || ORDER[a.kind] - ORDER[b.kind])
}

function currencyOf(entry: MonthEntry): Currency {
  if (entry.kind === 'movement') return entry.movement.amount.currency
  if (entry.kind === 'transfer') return entry.transfer.amount.currency
  if (entry.kind === 'saving') return entry.contribution.amount.currency
  return entry.purchase.cost.currency
}

/**
 * The kind filter "set-aside" keeps savings and investments; "transfer", transfers; the others,
 * only movements. Filtering by account keeps its movements and transfers: savings and investments
 * don't belong to an account.
 */
export function filterEntries(
  entries: readonly MonthEntry[],
  filters: MovementFilters,
): MonthEntry[] {
  return entries.filter((entry) => {
    if (filters.currency !== undefined && currencyOf(entry) !== filters.currency) return false
    if (entry.kind === 'transfer') {
      const { from, to } = entry.transfer
      return (
        filters.categoryId === undefined &&
        (filters.kind ?? 'transfer') === 'transfer' &&
        (filters.accountId === undefined || [from.id, to.id].includes(filters.accountId))
      )
    }
    if (entry.kind !== 'movement') {
      return (
        filters.categoryId === undefined &&
        filters.accountId === undefined &&
        (filters.kind ?? 'set-aside') === 'set-aside'
      )
    }
    const { category, account } = entry.movement
    return (
      (filters.kind === undefined || category.kind === filters.kind) &&
      (filters.categoryId === undefined || category.id === filters.categoryId) &&
      (filters.accountId === undefined || account.id === filters.accountId)
    )
  })
}

export type EntryDay = { date: IsoDate; label: string; entries: MonthEntry[] }

/** Consecutive entries of the same day, in the order given. */
export function groupEntriesByDay(entries: readonly MonthEntry[]): EntryDay[] {
  const days: EntryDay[] = []
  for (const entry of entries) {
    const last = days.at(-1)
    if (last?.date === entry.date) last.entries.push(entry)
    else days.push({ date: entry.date, label: formatDayLabel(entry.date), entries: [entry] })
  }
  return days
}

/**
 * What leaves the month has a minus sign; what comes in or back, a plus sign. A transfer only has
 * one when looking at one of its accounts (`accountId`).
 */
export function formatEntryAmount(entry: MonthEntry, accountId?: string): string {
  if (entry.kind === 'movement') return formatMovementAmount(entry.movement)
  if (entry.kind === 'transfer') return formatTransferAmount(entry.transfer, accountId)
  if (entry.kind === 'investment') {
    return formatMoney({ ...entry.purchase.cost, amount: -entry.purchase.cost.amount })
  }
  const { amount } = entry.contribution
  // A contribution leaves the month (minus); a withdrawal comes back (plus)
  return amount.amount > 0
    ? formatMoney({ ...amount, amount: -amount.amount })
    : `+${formatMoney({ ...amount, amount: -amount.amount })}`
}
