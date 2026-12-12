import type { Account, TransferInput } from '@chanchito/core'
import type { TestCredentials } from '@chanchito/supabase/testing'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAccountsApi } from '../accounts/api'
import { client as supabase, cleanUpUsers, otherUserClient, signInAsNewUser } from '../test/db'
import { createTransfersApi } from './api'

const { createAccount, deleteAccount } = createAccountsApi(supabase)
const { createTransfer, deleteTransfer, listTransfers, updateTransfer } =
  createTransfersApi(supabase)

let user: TestCredentials | undefined
let bank: Account
let cash: Account
let dollars: Account

const account = (name: string, currency: 'ARS' | 'USD' = 'ARS') =>
  createAccount({ name, emoji: 'bank', currency, initialBalance: { amount: 0, currency } })

beforeEach(async () => {
  user = await signInAsNewUser()
  bank = await account('Banco')
  cash = await account('Efectivo')
  dollars = await account('Dólares', 'USD')
})

afterEach(async () => {
  await cleanUpUsers(user)
  user = undefined
})

const input = (overrides: Partial<TransferInput> = {}): TransferInput => ({
  fromAccountId: bank.id,
  toAccountId: cash.id,
  amount: { amount: 1000000, currency: 'ARS' },
  occurredOn: '2026-11-10',
  description: 'Para el finde',
  ...overrides,
})

const ref = (a: Account) => ({ id: a.id, name: a.name, emoji: a.emoji, archived: a.archived })

describe('createTransfer', () => {
  it('stores the transfer and returns it with both accounts', async () => {
    expect(await createTransfer(input())).toEqual({
      id: expect.any(String),
      from: ref(bank),
      to: ref(cash),
      amount: { amount: 1000000, currency: 'ARS' },
      occurredOn: '2026-11-10',
      description: 'Para el finde',
      createdAt: expect.any(String),
    })
  })

  it('rejects accounts of different currencies with a message in Spanish', async () => {
    await expect(createTransfer(input({ toAccountId: dollars.id }))).rejects.toThrow(
      'Alguna de las cuentas ya no existe o no es de la misma moneda. Elegí otra.',
    )
  })

  it('rejects the same account on both sides', async () => {
    await expect(createTransfer(input({ toAccountId: bank.id }))).rejects.toThrow(
      'Algún dato de la transferencia no es válido. Revisalo y probá de nuevo.',
    )
  })
})

describe('listTransfers', () => {
  it('returns only the transfers of the month', async () => {
    for (const occurredOn of ['2026-10-31', '2026-11-01', '2026-11-30', '2026-12-01']) {
      await createTransfer(input({ occurredOn }))
    }

    const dates = (await listTransfers('2026-11')).map((t) => t.occurredOn).sort()

    expect(dates).toEqual(['2026-11-01', '2026-11-30'])
  })

  it('shows when an account was archived', async () => {
    await createTransfer(input())
    await deleteAccount(cash)

    const [transfer] = await listTransfers('2026-11')

    expect(transfer?.to).toEqual({ ...ref(cash), archived: true })
  })

  it("does not return other users' transfers", async () => {
    const other = await otherUserClient()
    try {
      const { data } = await other.client
        .from('accounts')
        .insert([
          { name: 'A', currency: 'ARS' },
          { name: 'B', currency: 'ARS' },
        ])
        .select('id')
      await other.client.from('transfers').insert({
        from_account_id: data?.[0]?.id,
        to_account_id: data?.[1]?.id,
        currency: 'ARS',
        amount: 1,
        occurred_on: '2026-11-10',
      })
      await createTransfer(input())

      expect(await listTransfers('2026-11')).toHaveLength(1)
    } finally {
      await cleanUpUsers(other.credentials)
      user = await signInAsNewUser()
    }
  })
})

describe('updateTransfer and deleteTransfer', () => {
  it('updates every field', async () => {
    const transfer = await createTransfer(input())

    const updated = await updateTransfer(transfer.id, {
      fromAccountId: cash.id,
      toAccountId: bank.id,
      amount: { amount: 500, currency: 'ARS' },
      occurredOn: '2026-11-11',
      description: null,
    })

    expect(updated).toMatchObject({
      id: transfer.id,
      from: ref(cash),
      to: ref(bank),
      amount: { amount: 500, currency: 'ARS' },
      occurredOn: '2026-11-11',
      description: null,
    })
  })

  it('deletes the transfer', async () => {
    const keep = await createTransfer(input({ description: 'Queda' }))
    const remove = await createTransfer(input({ description: 'Se va' }))

    await deleteTransfer(remove.id)

    expect((await listTransfers('2026-11')).map((t) => t.id)).toEqual([keep.id])
  })
})

describe('without a session', () => {
  it('reports errors in Spanish', async () => {
    const transfer = await createTransfer(input())
    await supabase.auth.signOut()

    await expect(listTransfers('2026-11')).rejects.toThrow(
      'No se pudieron cargar las transferencias.',
    )
    await expect(createTransfer(input())).rejects.toThrow(
      'No se pudo guardar la transferencia. Revisá tu conexión y probá de nuevo.',
    )
    await expect(updateTransfer(transfer.id, input())).rejects.toThrow(
      'No se pudo guardar la transferencia.',
    )
    await expect(deleteTransfer(transfer.id)).rejects.toThrow(
      'No se pudo eliminar la transferencia. Probá de nuevo.',
    )
  })
})
