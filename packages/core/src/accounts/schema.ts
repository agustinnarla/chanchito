import { z } from 'zod'
import { CategoryEmojiSchema } from '../categories/emojis'
import { CurrencySchema, MoneySchema } from '../money/schema'
import { characterCount, normalizeSpaces } from '../text'

export const ACCOUNT_NAME_MAX_LENGTH = 40

/** Same normalization as categories: trimmed, with single spaces (spec 015). */
export const AccountNameSchema = z
  .string()
  .transform(normalizeSpaces)
  .pipe(
    z
      .string()
      .min(1, 'Ingresá un nombre.')
      .refine((name) => characterCount(name) <= ACCOUNT_NAME_MAX_LENGTH, {
        message: `El nombre puede tener hasta ${ACCOUNT_NAME_MAX_LENGTH} caracteres.`,
      }),
  )

/** Accounts use the same emojis as categories. */
export const AccountEmojiSchema = CategoryEmojiSchema

/** What is needed to create an account. The initial balance may be negative (an overdraft). */
export const AccountInputSchema = z.object({
  name: AccountNameSchema,
  emoji: AccountEmojiSchema,
  currency: CurrencySchema,
  initialBalance: MoneySchema,
})

/** A stored account. Archived ones are kept for old movements but not offered for new ones. */
export const AccountSchema = z.object({
  id: z.string(),
  name: z.string(),
  emoji: z.string(),
  currency: CurrencySchema,
  initialBalance: MoneySchema,
  archived: z.boolean(),
})
