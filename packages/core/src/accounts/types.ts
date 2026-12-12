import type { z } from 'zod'
import type { CategoryKind } from '../categories/types'
import type { IsoDate } from '../dates'
import type { Money } from '../money'
import type { AccountInputSchema, AccountSchema } from './schema'

export type Account = z.infer<typeof AccountSchema>

export type AccountInput = z.infer<typeof AccountInputSchema>

/** What an account needs from a movement to compute its balance. */
export type AccountMovementFlow = {
  accountId: string
  kind: CategoryKind
  amount: Money
  occurredOn: IsoDate
}

/** What an account needs from a transfer to compute its balance. */
export type AccountTransferFlow = {
  fromAccountId: string
  toAccountId: string
  amount: Money
  occurredOn: IsoDate
}

/** Every movement and transfer of every account, to compute balances. */
export type AccountFlows = {
  movements: readonly AccountMovementFlow[]
  transfers: readonly AccountTransferFlow[]
}
