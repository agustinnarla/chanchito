import { z } from 'zod'
import type { Account } from '../accounts'
import { IsoDateSchema } from '../dates'
import { parsePositiveAmount } from '../money'
import { MOVEMENT_DESCRIPTION_MAX_LENGTH } from '../movements/form'
import { characterCount, normalizeSpaces } from '../text'
import type { TransferInput } from './types'

/** Raw values as typed in the transfer form. */
export type TransferFormValues = {
  fromAccountId: string
  toAccountId: string
  amount: string
  occurredOn: string
  description: string
}

export type TransferFormErrors = Partial<Record<keyof TransferFormValues, string>>

export type TransferFormResult =
  { ok: true; data: TransferInput } | { ok: false; errors: TransferFormErrors }

const IdSchema = z.uuid()

/**
 * Validates the transfer form; every invalid field gets its own message in Spanish. The amount is
 * in the source account's currency, and both accounts must share it.
 */
export function parseTransferForm(
  values: TransferFormValues,
  accounts: readonly Account[],
): TransferFormResult {
  const errors: TransferFormErrors = {}
  const from = IdSchema.safeParse(values.fromAccountId).success
    ? accounts.find((a) => a.id === values.fromAccountId)
    : undefined
  const to = IdSchema.safeParse(values.toAccountId).success
    ? accounts.find((a) => a.id === values.toAccountId)
    : undefined

  if (!from) errors.fromAccountId = 'Elegí desde qué cuenta.'
  if (!to) errors.toAccountId = 'Elegí a qué cuenta.'
  else if (from && to.id === from.id) errors.toAccountId = 'Elegí otra cuenta.'
  else if (from && to.currency !== from.currency) {
    errors.toAccountId = 'Las dos cuentas tienen que ser de la misma moneda.'
  }

  const amount = parsePositiveAmount(values.amount, from?.currency ?? 'ARS')
  if (typeof amount === 'string') errors.amount = amount

  if (!IsoDateSchema.safeParse(values.occurredOn).success) {
    errors.occurredOn = 'Ingresá una fecha válida.'
  }

  const description = normalizeSpaces(values.description)
  if (characterCount(description) > MOVEMENT_DESCRIPTION_MAX_LENGTH) {
    errors.description = `La descripción puede tener hasta ${MOVEMENT_DESCRIPTION_MAX_LENGTH} caracteres.`
  }

  if (!from || !to || typeof amount === 'string' || Object.keys(errors).length > 0) {
    return { ok: false, errors }
  }

  return {
    ok: true,
    data: {
      fromAccountId: from.id,
      toAccountId: to.id,
      amount,
      occurredOn: values.occurredOn,
      description: description === '' ? null : description,
    },
  }
}
