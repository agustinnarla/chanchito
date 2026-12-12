import { describe, expect, it } from 'vitest'
import {
  accountBalance,
  accountNameKey,
  accountTotals,
  AccountInputSchema,
  AccountNameSchema,
  defaultAccountId,
  formatBalanceForInput,
  groupAccountsByCurrency,
  initialBalanceFor,
  parseAccountForm,
  parseBalanceInput,
  type Account,
  type AccountFlows,
} from '.'

const ars = (amount: number) => ({ amount, currency: 'ARS' as const })
const usd = (amount: number) => ({ amount, currency: 'USD' as const })

function account(overrides: Partial<Account> = {}): Account {
  return {
    id: 'bank',
    name: 'Banco',
    emoji: 'bank',
    currency: 'ARS',
    initialBalance: ars(100000),
    archived: false,
    ...overrides,
  }
}

const TODAY = '2026-11-10'
const none: AccountFlows = { movements: [], transfers: [] }

describe('accountBalance', () => {
  it('is the initial balance plus income minus expenses', () => {
    const flows: AccountFlows = {
      movements: [
        { accountId: 'bank', kind: 'income', amount: ars(50000), occurredOn: '2026-11-01' },
        { accountId: 'bank', kind: 'expense', amount: ars(20000), occurredOn: '2026-11-02' },
      ],
      transfers: [],
    }

    expect(accountBalance(account(), flows, TODAY)).toEqual(ars(130000))
  })

  it('takes transfers out of the source and adds them to the target, keeping their sum', () => {
    const cash = account({ id: 'cash', name: 'Efectivo', initialBalance: ars(0) })
    const flows: AccountFlows = {
      movements: [],
      transfers: [
        { fromAccountId: 'bank', toAccountId: 'cash', amount: ars(30000), occurredOn: TODAY },
      ],
    }

    const bank = accountBalance(account(), flows, TODAY)
    const wallet = accountBalance(cash, flows, TODAY)

    expect(bank).toEqual(ars(70000))
    expect(wallet).toEqual(ars(30000))
    expect(bank.amount + wallet.amount).toBe(100000)
  })

  it('ignores movements and transfers dated after today', () => {
    const flows: AccountFlows = {
      movements: [
        { accountId: 'bank', kind: 'expense', amount: ars(20000), occurredOn: '2026-11-11' },
      ],
      transfers: [
        { fromAccountId: 'bank', toAccountId: 'x', amount: ars(5000), occurredOn: '2026-12-01' },
      ],
    }

    expect(accountBalance(account(), flows, TODAY)).toEqual(ars(100000))
  })

  it('counts what happened today', () => {
    const flows: AccountFlows = {
      movements: [{ accountId: 'bank', kind: 'expense', amount: ars(1), occurredOn: TODAY }],
      transfers: [],
    }

    expect(accountBalance(account(), flows, TODAY)).toEqual(ars(99999))
  })

  it("ignores other accounts' movements and transfers", () => {
    const flows: AccountFlows = {
      movements: [{ accountId: 'cash', kind: 'income', amount: ars(999), occurredOn: TODAY }],
      transfers: [{ fromAccountId: 'cash', toAccountId: 'x', amount: ars(5), occurredOn: TODAY }],
    }

    expect(accountBalance(account(), flows, TODAY)).toEqual(ars(100000))
  })

  it('can go negative', () => {
    const flows: AccountFlows = {
      movements: [{ accountId: 'bank', kind: 'expense', amount: ars(150000), occurredOn: TODAY }],
      transfers: [],
    }

    expect(accountBalance(account(), flows, TODAY)).toEqual(ars(-50000))
  })

  it('never mixes currencies', () => {
    const flows: AccountFlows = {
      movements: [{ accountId: 'bank', kind: 'income', amount: usd(100), occurredOn: TODAY }],
      transfers: [],
    }

    expect(() => accountBalance(account(), flows, TODAY)).toThrow(
      'No se pueden sumar montos de monedas distintas.',
    )
  })
})

describe('initialBalanceFor', () => {
  it('returns the initial balance that makes today’s balance the given one', () => {
    const flows: AccountFlows = {
      movements: [
        { accountId: 'bank', kind: 'income', amount: ars(50000), occurredOn: '2026-11-01' },
        { accountId: 'bank', kind: 'expense', amount: ars(20000), occurredOn: '2026-11-02' },
      ],
      transfers: [],
    }
    // Balance is 130.000; adjusting it to 100.000 lowers the initial balance by 30.000
    const initial = initialBalanceFor(ars(100000), account(), flows, TODAY)

    expect(initial).toEqual(ars(70000))
    expect(accountBalance(account({ initialBalance: initial }), flows, TODAY)).toEqual(ars(100000))
  })

  it('is the current balance itself for an account without movements', () => {
    expect(initialBalanceFor(ars(2500000), account(), none, TODAY)).toEqual(ars(2500000))
  })
})

describe('accountTotals', () => {
  it('sums each currency on its own, only for active accounts', () => {
    const accounts = [
      account({ id: 'a', initialBalance: ars(100) }),
      account({ id: 'b', initialBalance: ars(-30) }),
      account({ id: 'c', currency: 'USD', initialBalance: usd(500) }),
      account({ id: 'd', initialBalance: ars(1000), archived: true }),
    ]

    expect(accountTotals(accounts, none, TODAY)).toEqual({ ARS: ars(70), USD: usd(500) })
  })
})

describe('groupAccountsByCurrency', () => {
  it('splits active accounts into pesos and dollars, alphabetically, and archived apart', () => {
    const accounts = [
      account({ id: '1', name: 'mercado Pago' }),
      account({ id: '2', name: 'Banco' }),
      account({ id: '3', name: 'Ahorros USD', currency: 'USD', initialBalance: usd(0) }),
      account({ id: '4', name: 'Viejo', archived: true }),
    ]

    const groups = groupAccountsByCurrency(accounts)

    expect(groups.ARS.map((a) => a.name)).toEqual(['Banco', 'mercado Pago'])
    expect(groups.USD.map((a) => a.name)).toEqual(['Ahorros USD'])
    expect(groups.archived.map((a) => a.name)).toEqual(['Viejo'])
  })
})

describe('defaultAccountId', () => {
  const accounts = [
    account({ id: 'z', name: 'Zeta' }),
    account({ id: 'b', name: 'Billetera' }),
    account({ id: 'old', name: 'Archivada', archived: true }),
  ]

  it("is the last movement's account when it is active", () => {
    expect(defaultAccountId(accounts, 'z')).toBe('z')
  })

  it('is the first active account alphabetically otherwise', () => {
    expect(defaultAccountId(accounts, null)).toBe('b')
    expect(defaultAccountId(accounts, 'old')).toBe('b')
    expect(defaultAccountId(accounts, 'gone')).toBe('b')
  })

  it('is empty without active accounts', () => {
    expect(defaultAccountId([account({ archived: true })], null)).toBe('')
  })
})

describe('account names', () => {
  it('normalizes spaces and accepts 1 to 40 characters', () => {
    expect(AccountNameSchema.parse('  Mercado   Pago ')).toBe('Mercado Pago')
    expect(AccountNameSchema.safeParse('a'.repeat(40)).success).toBe(true)
  })

  it.each([
    ['', 'Ingresá un nombre.'],
    ['   ', 'Ingresá un nombre.'],
    ['a'.repeat(41), 'El nombre puede tener hasta 40 caracteres.'],
  ])('rejects %j', (name, message) => {
    const result = AccountNameSchema.safeParse(name)
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toBe(message)
  })

  it('compares names like the database index: ignoring case, not accents', () => {
    expect(accountNameKey(' Banco ')).toBe(accountNameKey('banco'))
    expect(accountNameKey('Dolares')).not.toBe(accountNameKey('Dólares'))
  })

  it('validates the whole input', () => {
    expect(
      AccountInputSchema.parse({
        name: ' Banco ',
        emoji: 'bank',
        currency: 'ARS',
        initialBalance: ars(-100),
      }),
    ).toEqual({ name: 'Banco', emoji: 'bank', currency: 'ARS', initialBalance: ars(-100) })
    expect(
      AccountInputSchema.safeParse({
        name: 'Banco',
        emoji: '🏦',
        currency: 'ARS',
        initialBalance: ars(0),
      }).success,
    ).toBe(false)
  })
})

describe('parseBalanceInput', () => {
  it('reads an empty field as zero', () => {
    expect(parseBalanceInput('', 'ARS')).toEqual(ars(0))
    expect(parseBalanceInput('  ', 'USD')).toEqual(usd(0))
  })

  it('accepts positive and negative amounts', () => {
    expect(parseBalanceInput('25.000', 'ARS')).toEqual(ars(2500000))
    expect(parseBalanceInput('-1.234,5', 'ARS')).toEqual(ars(-123450))
    expect(parseBalanceInput('−10', 'ARS')).toEqual(ars(-1000))
  })

  it('returns the error message for invalid amounts', () => {
    expect(parseBalanceInput('abc', 'ARS')).toBe('El monto no es válido. Usá el formato 1.234,56.')
    expect(parseBalanceInput('--5', 'ARS')).toBe('El monto no es válido. Usá el formato 1.234,56.')
  })
})

describe('formatBalanceForInput', () => {
  it('writes the balance so parseBalanceInput reads it back', () => {
    for (const cents of [0, 2500000, -123450, 5]) {
      expect(parseBalanceInput(formatBalanceForInput(cents), 'ARS')).toEqual(ars(cents))
    }
    expect(formatBalanceForInput(-123450)).toBe('-1234,50')
  })
})

describe('parseAccountForm', () => {
  const values = {
    name: ' Mercado Pago ',
    emoji: 'mobile_phone',
    currency: 'ARS',
    balance: '25.000',
  } as const

  it('returns the normalized values and the balance of today', () => {
    expect(parseAccountForm(values)).toEqual({
      ok: true,
      data: { name: 'Mercado Pago', emoji: 'mobile_phone', currency: 'ARS', balance: ars(2500000) },
    })
  })

  it('gives each invalid field its message', () => {
    expect(parseAccountForm({ ...values, name: '', balance: 'x' })).toEqual({
      ok: false,
      errors: {
        name: 'Ingresá un nombre.',
        balance: 'El monto no es válido. Usá el formato 1.234,56.',
      },
    })
    expect(parseAccountForm({ ...values, emoji: 'nope' }).ok).toBe(false)
  })
})
