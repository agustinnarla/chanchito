import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createAccount, createTestUser, deleteTestUsers, PG, type TestUser } from './helpers'

let alice: TestUser
let bob: TestUser
let aliceAccountId: string
let categoryId: string

beforeAll(async () => {
  alice = await createTestUser()
  bob = await createTestUser()
  aliceAccountId = await createAccount(alice.client, { name: 'Banco' })
  const { data, error } = await alice.client
    .from('categories')
    .insert({ name: 'Supermercado', kind: 'expense' })
    .select('id')
    .single()
  if (error) throw error
  categoryId = data.id
})

afterAll(async () => {
  await deleteTestUsers(alice, bob)
})

const movement = (accountId: string, currency: 'ARS' | 'USD' = 'ARS') => ({
  category_id: categoryId,
  account_id: accountId,
  amount: 1000,
  currency,
  occurred_on: '2026-11-10',
})

describe('movements and accounts', () => {
  it("rejects a movement in a currency other than its account's", async () => {
    const { error } = await alice.client.from('movements').insert(movement(aliceAccountId, 'USD'))

    expect(error?.code).toBe(PG.foreignKeyViolation)
  })

  it("rejects a movement in someone else's account", async () => {
    const bobAccountId = await createAccount(bob.client)
    const { error } = await alice.client.from('movements').insert(movement(bobAccountId))

    expect(error?.code).toBe(PG.foreignKeyViolation)
  })

  it('rejects a movement without an account', async () => {
    const { error } = await alice.client
      .from('movements')
      .insert({ ...movement(aliceAccountId), account_id: null })

    expect(error).not.toBeNull()
  })

  it('moves a movement to an account in another currency when both change together', async () => {
    const usdAccountId = await createAccount(alice.client, { name: 'Dólares', currency: 'USD' })
    const { data } = await alice.client
      .from('movements')
      .insert(movement(aliceAccountId))
      .select('id')
      .single()

    const { error } = await alice.client
      .from('movements')
      .update({ account_id: usdAccountId, currency: 'USD' })
      .eq('id', data?.id ?? '')

    expect(error).toBeNull()
  })

  it('blocks deleting an account with movements, and allows it once it has none', async () => {
    const id = await createAccount(alice.client, { name: 'Temporal' })
    await alice.client.from('movements').insert(movement(id))

    const blocked = await alice.client.from('accounts').delete().eq('id', id)
    expect(blocked.error?.code).toBe(PG.foreignKeyViolation)

    await alice.client.from('movements').delete().eq('account_id', id)
    const allowed = await alice.client.from('accounts').delete().eq('id', id)
    expect(allowed.error).toBeNull()
  })
})
