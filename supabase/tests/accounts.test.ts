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
let aliceAccountId: string

beforeAll(async () => {
  alice = await createTestUser()
  bob = await createTestUser()
  aliceAccountId = await createAccount(alice.client, { name: 'Banco', initial_balance: 500000 })
})

afterAll(async () => {
  await deleteTestUsers(alice, bob)
})

const insert = (overrides: Record<string, unknown>) =>
  alice.client.from('accounts').insert({ name: 'Otra', currency: 'ARS', ...overrides })

describe('accounts RLS', () => {
  it('sets user_id from the session, with the emoji by default and an exact balance', async () => {
    const { data, error } = await alice.client
      .from('accounts')
      .select('user_id, name, emoji, currency, initial_balance, archived_at')
      .eq('id', aliceAccountId)
      .single()

    expect(error).toBeNull()
    expect(data).toEqual({
      user_id: alice.id,
      name: 'Banco',
      emoji: 'bank',
      currency: 'ARS',
      initial_balance: 500000,
      archived_at: null,
    })
  })

  it('does not let another user read, update or delete them', async () => {
    expect((await bob.client.from('accounts').select('id')).data).toEqual([])

    const update = await bob.client
      .from('accounts')
      .update({ name: 'Mía' })
      .eq('id', aliceAccountId)
      .select('id')
    expect(update.data).toEqual([])

    const remove = await bob.client.from('accounts').delete().eq('id', aliceAccountId).select('id')
    expect(remove.data).toEqual([])
  })

  it('does not let a user create accounts for someone else', async () => {
    const { error } = await bob.client
      .from('accounts')
      .insert({ name: 'Banco', currency: 'ARS', user_id: alice.id })

    expect(error?.code).toBe(PG.insufficientPrivilege)
  })

  it('cannot be read or created without a session', async () => {
    expect((await anonClient().from('accounts').select('id')).error?.code).toBe(
      PG.insufficientPrivilege,
    )
    expect(
      (await anonClient().from('accounts').insert({ name: 'Banco', currency: 'ARS' })).error?.code,
    ).toBe(PG.insufficientPrivilege)
  })
})

describe('accounts constraints', () => {
  it.each([
    ['empty', ''],
    ['leading space', ' Banco'],
    ['repeated inner spaces', 'Mercado  Pago'],
    ['too long', 'a'.repeat(41)],
  ])('rejects a name that is %s', async (_, name) => {
    expect((await insert({ name })).error?.code).toBe(PG.checkViolation)
  })

  it('rejects the same name in the same currency, ignoring case', async () => {
    expect((await insert({ name: 'banco' })).error?.code).toBe(PG.uniqueViolation)
  })

  it('accepts the same name in another currency', async () => {
    expect((await insert({ name: 'Banco', currency: 'USD' })).error).toBeNull()
  })

  it('accepts a negative initial balance and rejects one beyond the safe range', async () => {
    expect((await insert({ name: 'Descubierto', initial_balance: -100000 })).error).toBeNull()
    expect(
      (await insert({ name: 'Enorme', initial_balance: Number.MAX_SAFE_INTEGER + 1 })).error?.code,
    ).toBe(PG.checkViolation)
  })

  it('rejects an emoji that is not a key', async () => {
    expect((await insert({ name: 'Con emoji', emoji: '🏦' })).error?.code).toBe(PG.checkViolation)
  })

  it('does not allow changing the currency', async () => {
    const { error } = await alice.client
      .from('accounts')
      .update({ currency: 'USD' })
      .eq('id', aliceAccountId)

    expect(error?.code).toBe(PG.insufficientPrivilege)
  })

  it('can change the name, emoji and initial balance, and be archived and restored', async () => {
    const id = await createAccount(alice.client, { name: 'Billetera' })
    const changed = await alice.client
      .from('accounts')
      .update({ name: 'Mercado Pago', emoji: 'mobile_phone', initial_balance: -500 })
      .eq('id', id)
    expect(changed.error).toBeNull()

    const archived = await alice.client
      .from('accounts')
      .update({ archived_at: new Date().toISOString() })
      .eq('id', id)
    expect(archived.error).toBeNull()

    const restored = await alice.client.from('accounts').update({ archived_at: null }).eq('id', id)
    expect(restored.error).toBeNull()
  })
})
