import { describe, expect, it } from 'vitest'
import { AccountError, duplicateAccountNameError } from './errors'

describe('duplicateAccountNameError', () => {
  it('names the currency', () => {
    const error = duplicateAccountNameError('USD')

    expect(error).toBeInstanceOf(AccountError)
    expect(error.message).toBe('Ya tenés una cuenta en dólares con ese nombre.')
  })

  it('points to the archived account when that is the one with the name', () => {
    expect(duplicateAccountNameError('ARS', true).message).toBe(
      'Ya tenés una cuenta en pesos archivada con ese nombre. Restaurala desde «Archivadas».',
    )
  })
})
