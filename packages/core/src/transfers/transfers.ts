import { sortAccounts, type Account } from '../accounts'
import { formatMoney } from '../money'
import type { Transfer } from './types'

/**
 * Accounts a transfer from `fromAccountId` can go to: the other active ones of the same currency,
 * alphabetically. `keepId` keeps an archived account that is already chosen (when editing).
 */
export function transferTargets(
  accounts: readonly Account[],
  fromAccountId: string,
  keepId?: string,
): Account[] {
  const from = accounts.find((a) => a.id === fromAccountId)
  if (!from) return []
  return sortAccounts(
    accounts.filter(
      (a) => a.id !== from.id && a.currency === from.currency && (!a.archived || a.id === keepId),
    ),
  )
}

/**
 * Without an account in focus, a transfer has no sign: it doesn't change the month. Looking at one
 * account, it is negative when it leaves it and positive when it comes in.
 */
export function formatTransferAmount(transfer: Transfer, accountId?: string): string {
  if (accountId === transfer.from.id) {
    return formatMoney({ ...transfer.amount, amount: -transfer.amount.amount })
  }
  if (accountId === transfer.to.id) return `+${formatMoney(transfer.amount)}`
  return formatMoney(transfer.amount)
}
