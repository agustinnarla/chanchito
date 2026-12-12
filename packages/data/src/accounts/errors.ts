import type { Currency } from '@chanchito/core'

/** Error with a user-facing message in Spanish. */
export class AccountError extends Error {
  override readonly name = 'AccountError'
}

const CURRENCY_NAMES: Record<Currency, string> = { ARS: 'pesos', USD: 'dólares' }

export function duplicateAccountNameError(currency: Currency, clashesWithArchived = false) {
  return new AccountError(
    clashesWithArchived
      ? `Ya tenés una cuenta en ${CURRENCY_NAMES[currency]} archivada con ese nombre. Restaurala desde «Archivadas».`
      : `Ya tenés una cuenta en ${CURRENCY_NAMES[currency]} con ese nombre.`,
  )
}

export const ACCOUNT_SAVE_ERROR =
  'No se pudo guardar la cuenta. Revisá tu conexión y probá de nuevo.'
