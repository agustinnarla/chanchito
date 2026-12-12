import { goalProgress, type SavingsGoal, type Contribution } from './savings'
import { accountBalance, type Account, type AccountFlows } from './accounts'
import { addMonths, monthOf } from './dates'
import { addMoney, type Currency, type Money } from './money'
import type { Movement } from './movements'

type Rule = {
  account_id: string
  amount: number
  description: string | null
  starts_on: string
  next_on: string
  account: { archived_at: string | null }
  category: { name: string; kind: 'expense' | 'income'; archived_at: string | null }
}
function lastDay(month: string) {
  return new Date(Date.parse(addMonths(month, 1) + '-01') - 86400000).toISOString().slice(0, 10)
}
function due(rule: Rule, month: string) {
  const date = month + rule.starts_on.slice(7)
  const end = lastDay(month)
  return date > end ? end : date
}
function active(r: Rule) {
  return !r.category.archived_at && !r.account.archived_at
}

type Event = { date: string; account: Account; label: string; amount: number }
type Closing = { date: string; account: Account; balance: Money; items: Event[] }

/** From today's actual balances, apply future entries and only unposted occurrences. */
export function forecast(
  accounts: Account[],
  flows: AccountFlows,
  rules: Rule[],
  today: string,
  through: string,
) {
  const start = monthOf(today)
  const end = lastDay(start)
  const live = accounts.filter((a) => !a.archived)
  const balances = new Map(live.map((a) => [a, accountBalance(a, flows, today)]))
  const events: Event[] = []
  for (const account of live) {
    for (const r of rules.filter(active)) {
      if (r.account_id !== account.id) continue
      for (let month = monthOf(r.next_on); month <= through; month = addMonths(month, 1)) {
        const date = month === monthOf(r.next_on) ? r.next_on : due(r, month)
        events.push({
          account,
          date,
          label: r.description || r.category.name,
          amount: r.category.kind === 'expense' ? -r.amount : r.amount,
        })
      }
    }
    for (const m of flows.movements) {
      if (m.accountId !== account.id || m.occurredOn <= today || monthOf(m.occurredOn) > through)
        continue
      events.push({
        account,
        date: m.occurredOn,
        label: m.kind === 'income' ? 'Ingreso registrado' : 'Gasto registrado',
        amount: m.kind === 'expense' ? -m.amount.amount : m.amount.amount,
      })
    }
    for (const t of flows.transfers) {
      if (t.occurredOn <= today || monthOf(t.occurredOn) > through) continue
      if (t.fromAccountId === account.id || t.toAccountId === account.id)
        events.push({
          account,
          date: t.occurredOn,
          label: 'Transferencia',
          amount: t.fromAccountId === account.id ? -t.amount.amount : t.amount.amount,
        })
    }
  }
  const total = () =>
    live.reduce(
      (sum, a) => sum + (a.currency === 'ARS' ? (balances.get(a) ?? a.initialBalance).amount : 0),
      0,
    )
  let minimum = total()
  const days: Closing[] = []
  events.sort((a, b) => a.date.localeCompare(b.date) || a.account.id.localeCompare(b.account.id))
  for (const [index, event] of events.entries()) {
    const { date, account, amount } = event
    const balance = addMoney(balances.get(account) ?? account.initialBalance, {
      amount,
      currency: account.currency,
    })
    balances.set(account, balance)
    const previous = days.at(-1)
    if (previous?.account === account && previous.date === date) {
      previous.items.push(event)
      previous.balance = balance
    } else days.push({ date, account, balance, items: [event] })
    if (date <= end && events[index + 1]?.date !== date) minimum = Math.min(minimum, total())
  }
  return {
    days,
    daily: Math.max(0, Math.floor(minimum / (Number(end.slice(-2)) - Number(today.slice(-2)) + 1))),
  }
}

const key = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ')
export function reviewPayment(
  history: Movement[],
  flows: AccountFlows,
  rules: Rule[],
  date: string,
  cents: number,
  accountId: string,
  merchant: string,
) {
  const expenses = history.filter(
    (m) => m.category.kind === 'expense' && m.amount.currency === 'ARS',
  )
  const matches = expenses.filter(
    (m) =>
      merchant.trim() &&
      m.description &&
      key(m.description) === key(merchant) &&
      m.occurredOn < date,
  )
  const categories = new Set(matches.map((m) => m.category.id))
  const recurring = [-1, -2].every((offset) =>
    matches.some(
      (m) =>
        monthOf(m.occurredOn) === addMonths(monthOf(date), offset) &&
        m.amount.amount === cents &&
        Math.abs(Number(m.occurredOn.slice(-2)) - Number(date.slice(-2))) <= 3,
    ),
  )
  return {
    categoryId: categories.size === 1 ? matches[0]?.category.id : undefined,
    recurring,
    duplicate: expenses.some((m) => m.occurredOn === date && m.amount.amount === cents),
    fixed: rules.some(
      (r) =>
        active(r) &&
        r.account_id === accountId &&
        r.category.kind === 'expense' &&
        r.amount === cents &&
        r.next_on <= date &&
        due(r, monthOf(date)) === date,
    ),
    transfer:
      flows.transfers.some(
        (t) =>
          t.occurredOn === date &&
          t.amount.amount === cents &&
          t.amount.currency === 'ARS' &&
          t.fromAccountId === accountId,
      ) ||
      history.some(
        (m) =>
          m.occurredOn === date &&
          m.category.kind === 'income' &&
          m.account.id !== accountId &&
          m.amount.currency === 'ARS' &&
          m.amount.amount === cents,
      ),
  }
}

export function spendingTip(
  current: Movement[],
  previous: Movement[],
  today: string,
  currency: Currency,
) {
  const cutoff = Math.min(
    Number(today.slice(-2)),
    Number(lastDay(addMonths(monthOf(today), -1)).slice(-2)),
  )
  function totals(rows: Movement[]) {
    const sums = new Map<string, number>()
    for (const m of rows) {
      if (
        m.category.kind === 'expense' &&
        m.amount.currency === currency &&
        Number(m.occurredOn.slice(-2)) <= cutoff
      )
        sums.set(m.category.id, (sums.get(m.category.id) ?? 0) + m.amount.amount)
    }
    return sums
  }
  const before = totals(previous)
  const now = totals(current)
  let best = 0
  let tip
  for (const [id, amount] of now) {
    const prior = before.get(id)
    if (!prior || prior - amount <= best) continue
    best = prior - amount
    const percent = Math.floor((best * 100) / prior)
    if (percent)
      tip =
        'Del 1 al ' +
        cutoff +
        ' gastaste un ' +
        percent +
        '% menos en ' +
        (current.find((m) => m.category.id === id)?.category.name ?? 'esta categoría') +
        ' que el mes pasado.'
  }
  return tip
}

export function goalTip(goal: SavingsGoal, entries: Contribution[], today: string) {
  if (goal.archived) return
  const rows = entries.filter((c) => c.goalId === goal.id && c.occurredOn <= today)
  const progress = goalProgress(goal, rows, null)
  if (!progress.remaining || !progress.ratio || progress.ratio < 0) return
  if (progress.reached) return '¡Llegaste a tu meta de ' + goal.name + '!'
  const month = monthOf(today)
  const from = addMonths(month, -3)
  const net = rows.reduce(
    (sum, c) =>
      monthOf(c.occurredOn) >= from && monthOf(c.occurredOn) < month ? sum + c.amount.amount : sum,
    0,
  )
  const percent = Math.floor(progress.ratio * 100)
  if (!percent) return
  const message = 'Ya ahorraste el ' + percent + '% para ' + goal.name + '.'
  if (net <= 0) return message
  const months = Math.ceil((progress.remaining.amount * 3) / net)
  return (
    message +
    ' Al ritmo de los últimos tres meses, te falta' +
    (months === 1 ? ' un mes.' : 'n unos ' + months + ' meses.')
  )
}
