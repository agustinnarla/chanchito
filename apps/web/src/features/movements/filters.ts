import type { Account, Category, Currency, MovementFilters } from '@chanchito/core'

/** Filter params in the URL, in Spanish: ?tipo=gasto&categoria=<id>&moneda=USD&cuenta=<id> */
export const FILTER_PARAMS = {
  kind: 'tipo',
  categoryId: 'categoria',
  currency: 'moneda',
  accountId: 'cuenta',
} as const

type Kind = NonNullable<MovementFilters['kind']>

const KIND_PARAM: Record<Kind, string> = {
  expense: 'gasto',
  income: 'ingreso',
  'set-aside': 'ahorro',
  transfer: 'transferencia',
}
const CURRENCIES: Currency[] = ['ARS', 'USD']

/** Reads the filters from the URL, ignoring invalid values and unknown categories or accounts. */
export function readFilters(
  params: URLSearchParams,
  categories: Category[],
  accounts: Account[] = [],
): MovementFilters {
  const filters: MovementFilters = {}

  const kindParam = params.get(FILTER_PARAMS.kind)
  const kind = (Object.keys(KIND_PARAM) as Kind[]).find((k) => KIND_PARAM[k] === kindParam)
  if (kind) filters.kind = kind

  const categoryId = params.get(FILTER_PARAMS.categoryId)
  if (categoryId && categories.some((c) => c.id === categoryId)) filters.categoryId = categoryId

  const currency = params.get(FILTER_PARAMS.currency)
  const knownCurrency = CURRENCIES.find((c) => c === currency)
  if (knownCurrency) filters.currency = knownCurrency

  const accountId = params.get(FILTER_PARAMS.accountId)
  if (accountId && accounts.some((a) => a.id === accountId)) filters.accountId = accountId

  return filters
}

/** Writes the filters into the URL params, keeping the others (like the month). */
export function writeFilters(params: URLSearchParams, filters: MovementFilters): URLSearchParams {
  const next = new URLSearchParams(params)
  const set = (key: string, value: string | undefined) =>
    value === undefined ? next.delete(key) : next.set(key, value)

  set(FILTER_PARAMS.kind, filters.kind && KIND_PARAM[filters.kind])
  set(FILTER_PARAMS.categoryId, filters.categoryId)
  set(FILTER_PARAMS.currency, filters.currency)
  set(FILTER_PARAMS.accountId, filters.accountId)
  return next
}

export function hasFilters(filters: MovementFilters): boolean {
  return Object.values(filters).some((value) => value !== undefined)
}
