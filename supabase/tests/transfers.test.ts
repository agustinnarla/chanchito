import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  anonClient,
  createAccount,
  createTestUser,
  deleteTestUsers,
  PG,
  type TestUser,
} from './helpers'

let alice: TestUser
let bob: TestUser
let bank: string
let cash: string
let dollars: string
let transferId: string

const transfer = (overrides: Record<string, unknown> = {}) => ({
  from_account_id: bank,
  to_account_id: cash,
  currency: 'ARS',
  amount: 1000000,
  occurred_on: '2026-11-10',
  description: null,
  ...overrides,
})

beforeAll(async () => {
  alice = await createTestUser()
  bob = await createTestUser()
  bank = await createAccount(alice.client, { name: 'Banco' })
  cash = await createAccount(alice.client, { name: 'Efectivo' })
  dollars = await createAccount(alice.client, { name: 'Dólares', currency: 'USD' })

  const { data, error } = await alice.client
    .from('transfers')
    .insert(transfer())
    .select('id')
    .single()
  if (error) throw error
  transferId = data.id
})

afterAll(async () => {
  await deleteTestUsers(alice, bob)
})

const insert = (overrides: Record<string, unknown>) =>
  alice.client.from('transfers').insert(transfer(overrides))

describe('transfers RLS', () => {
  it('sets user_id from the session and keeps the amount exact', async () => {
    const { data, error } = await alice.client
      .from('transfers')
      .select('user_id, amount, currency')
      .eq('id', transferId)
      .single()

    expect(error).toBeNull()
    expect(data).toEqual({ user_id: alice.id, amount: 1000000, currency: 'ARS' })
  })

  it('does not let another user read, update or delete them', async () => {
    expect((await bob.client.from('transfers').select('id')).data).toEqual([])

    const update = await bob.client
      .from('transfers')
      .update({ amount: 1 })
      .eq('id', transferId)
      .select('id')
    expect(update.data).toEqual([])

    const remove = await bob.client.from('transfers').delete().eq('id', transferId).select('id')
    expect(remove.data).toEqual([])
  })

  it("does not let a user transfer from or to someone else's account", async () => {
    const bobAccount = await createAccount(bob.client)
    const { error } = await bob.client
      .from('transfers')
      .insert(transfer({ from_account_id: bobAccount, to_account_id: cash }))

    expect(error?.code).toBe(PG.foreignKeyViolation)
  })

  it('does not let a user create transfers for someone else', async () => {
    const { error } = await bob.client
      .from('transfers')
      .insert({ ...transfer(), user_id: alice.id })

    expect(error?.code).toBe(PG.insufficientPrivilege)
  })

  it('cannot be read or created without a session', async () => {
    expect((await anonClient().from('transfers').select('id')).error?.code).toBe(
      PG.insufficientPrivilege,
    )
    expect((await anonClient().from('transfers').insert(transfer())).error?.code).toBe(
      PG.insufficientPrivilege,
    )
  })
})

describe('transfers constraints', () => {
  it('rejects accounts of different currencies', async () => {
    expect((await insert({ to_account_id: dollars })).error?.code).toBe(PG.foreignKeyViolation)
  })

  it('rejects a currency other than the accounts', async () => {
    expect((await insert({ currency: 'USD' })).error?.code).toBe(PG.foreignKeyViolation)
  })

  it('rejects transferring from an account to itself', async () => {
    expect((await insert({ to_account_id: bank })).error?.code).toBe(PG.checkViolation)
  })

  it.each([0, -1, Number.MAX_SAFE_INTEGER + 1])('rejects the amount %i', async (amount) => {
    expect((await insert({ amount })).error?.code).toBe(PG.checkViolation)
  })

  it.each([
    ['empty', ''],
    ['repeated inner spaces', 'Para  el finde'],
    ['too long', 'a'.repeat(101)],
  ])('rejects a description that is %s', async (_, description) => {
    expect((await insert({ description })).error?.code).toBe(PG.checkViolation)
  })

  it('blocks deleting an account with transfers', async () => {
    const { error } = await alice.client.from('accounts').delete().eq('id', cash)

    expect(error?.code).toBe(PG.foreignKeyViolation)
  })

  it('can be edited and deleted', async () => {
    const { data } = await insert({ amount: 500 }).select('id').single()
    const id = data?.id ?? ''

    const update = await alice.client
      .from('transfers')
      .update({ from_account_id: cash, to_account_id: bank, amount: 700 })
      .eq('id', id)
    expect(update.error).toBeNull()

    expect((await alice.client.from('transfers').delete().eq('id', id)).error).toBeNull()
  })

  it('goes away with its user', async () => {
    const temp = await createTestUser()
    const a = await createAccount(temp.client, { name: 'A' })
    const b = await createAccount(temp.client, { name: 'B' })
    const { error } = await temp.client
      .from('transfers')
      .insert(transfer({ from_account_id: a, to_account_id: b }))
    expect(error).toBeNull()

    await expect(deleteTestUsers(temp)).resolves.toBeUndefined()
  })
})
