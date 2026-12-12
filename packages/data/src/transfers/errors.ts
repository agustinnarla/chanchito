/** Error with a user-facing message in Spanish. */
export class TransferError extends Error {
  override readonly name = 'TransferError'
}

const PG_FOREIGN_KEY_VIOLATION = '23503'
const PG_CHECK_VIOLATION = '23514'

/** Translates a PostgREST error on insert or update into a message for the user. */
export function toTransferSaveError(error: { code: string }): TransferError {
  switch (error.code) {
    case PG_FOREIGN_KEY_VIOLATION:
      return new TransferError(
        'Alguna de las cuentas ya no existe o no es de la misma moneda. Elegí otra.',
      )
    case PG_CHECK_VIOLATION:
      return new TransferError(
        'Algún dato de la transferencia no es válido. Revisalo y probá de nuevo.',
      )
    default:
      return new TransferError(
        'No se pudo guardar la transferencia. Revisá tu conexión y probá de nuevo.',
      )
  }
}
