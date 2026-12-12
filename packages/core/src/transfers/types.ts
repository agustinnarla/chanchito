import type { IsoDate } from '../dates'
import type { Money } from '../money'

/** One side of a transfer. */
export type TransferAccount = {
  id: string
  name: string
  /** A key from CATEGORY_EMOJIS. */
  emoji: string
  archived: boolean
}

/** Money moved between two accounts of the same currency (spec 015). Not income nor expense. */
export type Transfer = {
  id: string
  from: TransferAccount
  to: TransferAccount
  /** Always positive, in both accounts' currency. */
  amount: Money
  occurredOn: IsoDate
  description: string | null
  /** Timestamp, used to sort transfers of the same day. */
  createdAt: string
}

/** What is needed to create or update a transfer. */
export type TransferInput = {
  fromAccountId: string
  toAccountId: string
  amount: Money
  occurredOn: IsoDate
  description: string | null
}
