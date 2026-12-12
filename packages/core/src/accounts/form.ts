import { formatAmountForInput, MoneyError, parseMoney, type Currency, type Money } from '../money'
import type { CategoryEmoji } from '../categories/emojis'
import { AccountEmojiSchema, AccountNameSchema } from './schema'

/** Raw values as typed in the account form. `balance` is how much there is today. */
export type AccountFormValues = {
  name: string
  emoji: string
  currency: Currency
  balance: string
}

export type AccountFormErrors = Partial<Record<keyof AccountFormValues, string>>

export type AccountFormData = {
  name: string
  emoji: CategoryEmoji
  currency: Currency
  balance: Money
}

export type AccountFormResult =
  { ok: true; data: AccountFormData } | { ok: false; errors: AccountFormErrors }

const MINUS = /^[-−]/

/** A balance as editable text, with a minus sign when negative: "-1234,5" is read back as is. */
export function formatBalanceForInput(cents: number): string {
  return cents < 0 ? `-${formatAmountForInput(-cents)}` : formatAmountForInput(cents)
}

/**
 * Parses a balance typed in a form: empty means zero, and it may be negative (an overdraft).
 * Returns the error message when it isn't valid.
 */
export function parseBalanceInput(text: string, currency: Currency): Money | string {
  const trimmed = text.trim()
  if (trimmed === '') return { amount: 0, currency }
  const negative = MINUS.test(trimmed)
  try {
    const money = parseMoney(negative ? trimmed.slice(1) : trimmed, currency)
    return negative ? { ...money, amount: -money.amount } : money
  } catch (error) {
    if (!(error instanceof MoneyError)) throw error
    return error.code === 'negative' || error.code === 'empty'
      ? 'El monto no es válido. Usá el formato 1.234,56.'
      : error.message
  }
}

/** Validates the account form; every invalid field gets its own message in Spanish. */
export function parseAccountForm(values: AccountFormValues): AccountFormResult {
  const errors: AccountFormErrors = {}

  const name = AccountNameSchema.safeParse(values.name)
  if (!name.success) errors.name = name.error.issues[0]?.message

  const emoji = AccountEmojiSchema.safeParse(values.emoji)
  if (!emoji.success) errors.emoji = emoji.error.issues[0]?.message

  const balance = parseBalanceInput(values.balance, values.currency)
  if (typeof balance === 'string') errors.balance = balance

  if (!name.success || !emoji.success || typeof balance === 'string') return { ok: false, errors }

  return {
    ok: true,
    data: { name: name.data, emoji: emoji.data, currency: values.currency, balance },
  }
}
