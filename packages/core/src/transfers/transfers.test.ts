import { describe, expect, it } from 'vitest'
import type { Account } from '../accounts'
import { formatTransferAmount, parseTransferForm, transferTargets, type Transfer } from '.'

const account = (id: string, name: string, overrides: Partial<Account> = {}): Account => ({
  id,
  name,
  emoji: 'bank',
  currency: 'ARS',
  initialBalance: { amount: 0, currency: overrides.currency ?? 'ARS' },
  archived: false,
  ...overrides,
})

const BANK = '00000000-0000-4000-8000-000000000001'
const CASH = '00000000-0000-4000-8000-000000000002'
const USD = '00000000-0000-4000-8000-000000000003'
const OLD = '00000000-0000-4000-8000-000000000004'
const MP = '00000000-0000-4000-8000-000000000005'

const accounts = [
  account(CASH, 'Efectivo'),
  account(BANK, 'Banco'),
  account(USD, 'Dólares', { currency: 'USD' }),
  account(OLD, 'Vieja', { archived: true }),
  account(MP, 'Mercado Pago'),
]

describe('transferTargets', () => {
  it('offers the other active accounts of the same currency, alphabetically', () => {
    expect(transferTargets(accounts, BANK).map((a) => a.name)).toEqual(['Efectivo', 'Mercado Pago'])
  })

  it('keeps an archived account when it is the one already chosen', () => {
    expect(transferTargets(accounts, BANK, OLD).map((a) => a.name)).toEqual([
      'Efectivo',
      'Mercado Pago',
      'Vieja',
    ])
  })

  it('is empty without a source or without another account in that currency', () => {
    expect(transferTargets(accounts, '')).toEqual([])
    expect(transferTargets(accounts, USD)).toEqual([])
  })
})

describe('parseTransferForm', () => {
  const values = {
    fromAccountId: BANK,
    toAccountId: CASH,
    amount: '10.000',
    occurredOn: '2026-11-10',
    description: '  Para  el finde ',
  }

  it("returns the transfer in the source account's currency", () => {
    expect(parseTransferForm(values, accounts)).toEqual({
      ok: true,
      data: {
        fromAccountId: BANK,
        toAccountId: CASH,
        amount: { amount: 1000000, currency: 'ARS' },
        occurredOn: '2026-11-10',
        description: 'Para el finde',
      },
    })
  })

  it('stores an empty description as null', () => {
    const result = parseTransferForm({ ...values, description: '  ' }, accounts)
    expect(result.ok && result.data.description).toBeNull()
  })

  it('asks for both accounts', () => {
    expect(parseTransferForm({ ...values, fromAccountId: '', toAccountId: '' }, accounts)).toEqual({
      ok: false,
      errors: { fromAccountId: 'Elegí desde qué cuenta.', toAccountId: 'Elegí a qué cuenta.' },
    })
  })

  it('rejects the same account on both sides', () => {
    const result = parseTransferForm({ ...values, toAccountId: BANK }, accounts)
    expect(result).toEqual({ ok: false, errors: { toAccountId: 'Elegí otra cuenta.' } })
  })

  it('rejects accounts of different currencies', () => {
    const result = parseTransferForm({ ...values, toAccountId: USD }, accounts)
    expect(result).toEqual({
      ok: false,
      errors: { toAccountId: 'Las dos cuentas tienen que ser de la misma moneda.' },
    })
  })

  it('validates the amount, the date and the description', () => {
    expect(
      parseTransferForm(
        { ...values, amount: '0', occurredOn: '2026-02-30', description: 'a'.repeat(101) },
        accounts,
      ),
    ).toEqual({
      ok: false,
      errors: {
        amount: 'El monto tiene que ser mayor a 0.',
        occurredOn: 'Ingresá una fecha válida.',
        description: 'La descripción puede tener hasta 100 caracteres.',
      },
    })
  })
})

describe('formatTransferAmount', () => {
  const transfer: Transfer = {
    id: 't-1',
    from: { id: BANK, name: 'Banco', emoji: 'bank', archived: false },
    to: { id: CASH, name: 'Efectivo', emoji: 'money_bag', archived: false },
    amount: { amount: 1000000, currency: 'ARS' },
    occurredOn: '2026-11-10',
    description: null,
    createdAt: '2026-11-10T12:00:00Z',
  }

  it('has no sign when no account is in focus', () => {
    expect(formatTransferAmount(transfer)).toBe('$ 10.000,00')
  })

  it('is negative for the source account and positive for the target', () => {
    expect(formatTransferAmount(transfer, BANK)).toBe('-$ 10.000,00')
    expect(formatTransferAmount(transfer, CASH)).toBe('+$ 10.000,00')
  })
})
