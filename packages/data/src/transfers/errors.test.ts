import { describe, expect, it } from 'vitest'
import { toTransferSaveError, TransferError } from './errors'

describe('toTransferSaveError', () => {
  it('maps a foreign key violation to a missing or mismatched account message', () => {
    const error = toTransferSaveError({ code: '23503' })

    expect(error).toBeInstanceOf(TransferError)
    expect(error.message).toBe(
      'Alguna de las cuentas ya no existe o no es de la misma moneda. Elegí otra.',
    )
  })

  it('maps a check violation to an invalid data message', () => {
    expect(toTransferSaveError({ code: '23514' }).message).toBe(
      'Algún dato de la transferencia no es válido. Revisalo y probá de nuevo.',
    )
  })

  it('falls back to a generic message', () => {
    expect(toTransferSaveError({ code: '' }).message).toBe(
      'No se pudo guardar la transferencia. Revisá tu conexión y probá de nuevo.',
    )
  })
})
