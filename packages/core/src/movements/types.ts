import type { CategoryKind } from '../categories'
import type { IsoDate } from '../dates'
import type { Currency, Money } from '../money'

export type MovementCategory = {
  id: string
  name: string
  kind: CategoryKind
  archived: boolean
  /** A key from CATEGORY_EMOJIS; show it through `resolveCategoryEmoji`. */
  emoji: string
}

/** The account a movement belongs to (spec 015). */
export type MovementAccount = {
  id: string
  name: string
  /** A key from CATEGORY_EMOJIS. */
  emoji: string
  archived: boolean
}

/** A stored movement. The amount is always positive; the kind comes from the category. */
export type Movement = {
  id: string
  amount: Money
  occurredOn: IsoDate
  description: string | null
  category: MovementCategory
  /** Its currency is the movement's. */
  account: MovementAccount
  /** Timestamp, used to sort movements of the same day. */
  createdAt: string
}

/** What is needed to create or update a movement. */
export type MovementInput = {
  categoryId: string
  /** The amount must be in this account's currency. */
  accountId: string
  amount: Money
  occurredOn: IsoDate
  description: string | null
}

export type MovementFilters = {
  /**
   * 'set-aside': savings and investments (spec 012); 'transfer': transfers between accounts
   * (spec 015). Neither are movements.
   */
  kind?: CategoryKind | 'set-aside' | 'transfer'
  categoryId?: string
  currency?: Currency
  accountId?: string
}
