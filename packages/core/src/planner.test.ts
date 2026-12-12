import { expect, it } from 'vitest'
import { goalTip, forecast, reviewPayment, spendingTip } from './planner'
import type { Movement } from './movements'

const account = {
  id: 'a',
  name: 'Banco',
  archived: false,
  emoji: 'bank' as const,
  currency: 'ARS' as const,
  initialBalance: { amount: 1000, currency: 'ARS' as const },
}
const rule = {
  account_id: 'a',
  starts_on: '2026-01-31',
  next_on: '2026-02-28',
  amount: 600,
  description: null,
  category: { name: 'Gas', kind: 'expense' as const, archived_at: null },
  account: { archived_at: null },
}
const empty = { movements: [], transfers: [] }
it('projects pending dates through short months and skips archived rules', () => {
  const plan = forecast(
    [account],
    empty,
    [rule, { ...rule, account: { archived_at: 'ayer' } }],
    '2026-02-27',
    '2026-03',
  )
  expect(plan.days.map((d) => [d.date, d.balance.amount])).toEqual([
    ['2026-02-28', 400],
    ['2026-03-31', -200],
  ])
  expect(plan.daily).toBe(200)
})
it('counts actual transfers once, keeps currencies separate and floors negative room at zero', () => {
  const plan = forecast(
    [
      account,
      { ...account, id: 'b', initialBalance: { amount: 0, currency: 'ARS' } },
      { ...account, id: 'c', currency: 'USD', initialBalance: { amount: 999, currency: 'USD' } },
    ],
    {
      movements: [
        {
          accountId: 'a',
          kind: 'expense',
          amount: { amount: 1200, currency: 'ARS' },
          occurredOn: '2026-02-26',
        },
      ],
      transfers: [
        {
          fromAccountId: 'a',
          toAccountId: 'b',
          amount: { amount: 500, currency: 'ARS' },
          occurredOn: '2026-02-28',
        },
      ],
    },
    [],
    '2026-02-27',
    '2026-02',
  )
  expect(plan.days.map((d) => d.balance.amount)).toEqual([-700, 500])
  expect(plan.daily).toBe(0)
})
function expense(date: string, amount = 600): Movement {
  return {
    id: date,
    createdAt: date,
    description: 'Café',
    account,
    occurredOn: date,
    amount: { amount, currency: 'ARS' },
    category: { id: 'cat', kind: 'expense', name: 'Comida', emoji: 'food', archived: false },
  }
}
const history = [expense('2026-01-31'), expense('2026-02-28'), expense('2026-03-31')]
it('recognizes repeated purchases and warns about matching payments', () => {
  expect(reviewPayment(history, empty, [rule], '2026-03-31', 600, 'a', ' CAFÉ ')).toMatchObject({
    categoryId: 'cat',
    duplicate: true,
    fixed: true,
    recurring: true,
  })
  expect(reviewPayment([], empty, [], '2026-03-31', 600, 'a', '')).toMatchObject({
    duplicate: false,
    recurring: false,
  })
})
it('compares the same days, ignoring future purchases', () => {
  expect(
    spendingTip(
      [expense('2026-03-05', 450), expense('2026-03-15')],
      [expense('2026-02-01')],
      '2026-03-10',
      'ARS',
    ),
  ).toContain('25% menos')
})

it('estimates a goal from three complete months including withdrawals', () => {
  const goal = {
    id: 'g',
    name: 'Viaje',
    emoji: 'plane',
    savingCurrency: 'ARS' as const,
    target: { currency: 'ARS' as const, amount: 1200 },
    archived: false,
  }
  const rows = [300, -100, 400].map((amount, i) => ({
    goalId: 'g',
    id: String(i),
    occurredOn: '2026-0' + (i + 1) + '-15',
    amount: { amount, currency: 'ARS' as const },
  }))
  expect(goalTip(goal, rows, '2026-04-12')).toContain('50%')
  expect(goalTip(goal, rows, '2026-04-12')).toContain('3 meses')
  expect(goalTip(goal, [], '2026-04-12')).toBeUndefined()
})
it('groups future credits and debits at close and identifies a transfer', () => {
  const date = '2026-02-28'
  const flows = {
    movements: [
      {
        accountId: 'a',
        kind: 'income' as const,
        amount: { currency: 'ARS' as const, amount: 200 },
        occurredOn: date,
      },
      {
        accountId: 'a',
        kind: 'expense' as const,
        amount: { currency: 'ARS' as const, amount: 300 },
        occurredOn: date,
      },
    ],
    transfers: [
      {
        fromAccountId: 'a',
        toAccountId: 'b',
        amount: { currency: 'ARS' as const, amount: 100 },
        occurredOn: date,
      },
    ],
  }
  const plan = forecast(
    [account],
    flows,
    [{ ...rule, description: 'Sueldo', category: { ...rule.category, kind: 'income' } }],
    '2026-02-27',
    '2026-02',
  )
  expect(plan.days).toHaveLength(1)
  expect(plan.days[0]?.balance.amount).toBe(1400)
  expect(reviewPayment([], flows, [], date, 100, 'a', '').transfer).toBe(true)
  const other = expense(date)
  expect(
    reviewPayment(
      [{ ...other, category: { ...other.category, kind: 'income' } }],
      empty,
      [],
      date,
      600,
      'b',
      '',
    ).transfer,
  ).toBe(true)
  expect(spendingTip([other], [], date, 'ARS')).toBeUndefined()
})
