import type { Account, AccountInput, Category } from '@chanchito/core'
import type { TestCredentials } from '@chanchito/supabase/testing'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createCategoriesApi } from '../categories/api'
import { createMovementsApi } from '../movements/api'
import { PAGE_SIZE } from '../paginate'
import { client as supabase, cleanUpUsers, otherUserClient, signInAsNewUser } from '../test/db'
import { createTransfersApi } from '../transfers/api'
import { createAccountsApi } from './api'

const {
  createAccount,
  deleteAccount,
  lastUsedAccountId,
  listAccountFlows,
  listAccounts,
  restoreAccount,
  updateAccount,
} = createAccountsApi(supabase)
const { createCategory } = createCategoriesApi(supabase)
const { createMovement } = createMovementsApi(supabase)
const { createTransfer } = createTransfersApi(supabase)

let user: TestCredentials | undefined
let comida: Category

beforeEach(async () => {
  user = await signInAsNewUser()
  comida = await createCategory({ name: 'Comida', kind: 'expense' })
})

afterEach(async () => {
  await cleanUpUsers(user)
  user = undefined
})

const ars = (amount: number) => ({ amount, currency: 'ARS' as const })

const input = (overrides: Partial<AccountInput> = {}): AccountInput => ({
  name: 'Banco',
  emoji: 'bank',
  currency: 'ARS',
  initialBalance: ars(0),
  ...overrides,
})

const spend = (account: Account, amount: number, occurredOn = '2026-11-01') =>
  createMovement({
    categoryId: comida.id,
    accountId: account.id,
    amount: { amount, currency: account.currency },
    occurredOn,
    description: null,
  })

describe('createAccount', () => {
  it('stores a normalized account with its initial balance', async () => {
    const account = await createAccount(
      input({ name: '  Mercado   Pago ', emoji: 'mobile_phone', initialBalance: ars(2500000) }),
    )

    expect(account).toEqual({
      id: expect.any(String),
      name: 'Mercado Pago',
      emoji: 'mobile_phone',
      currency: 'ARS',
      initialBalance: ars(2500000),
      archived: false,
    })
    expect(await listAccounts()).toEqual([account])
  })

  it('accepts a negative initial balance', async () => {
    const account = await createAccount(input({ initialBalance: ars(-5000) }))

    expect(account.initialBalance).toEqual(ars(-5000))
  })

  it('rejects an invalid name with a message in Spanish', async () => {
    await expect(createAccount(input({ name: '   ' }))).rejects.toThrow('Ingresá un nombre.')
  })

  it('rejects a repeated name in the same currency, but not in the other one', async () => {
    await createAccount(input())

    await expect(createAccount(input({ name: 'banco' }))).rejects.toThrow(
      'Ya tenés una cuenta en pesos con ese nombre.',
    )
    await expect(
      createAccount(input({ currency: 'USD', initialBalance: { amount: 0, currency: 'USD' } })),
    ).resolves.toMatchObject({ name: 'Banco', currency: 'USD' })
  })

  it('says when the repeated name is an archived account', async () => {
    const account = await createAccount(input())
    await spend(account, 100)
    await deleteAccount(account)

    await expect(createAccount(input())).rejects.toThrow(
      'Ya tenés una cuenta en pesos archivada con ese nombre. Restaurala desde «Archivadas».',
    )
  })

  it('rejects an initial balance in another currency', async () => {
    await expect(
      createAccount(input({ initialBalance: { amount: 1, currency: 'USD' } })),
    ).rejects.toThrow('No se pudo guardar la cuenta.')
  })
})

describe('updateAccount', () => {
  it('changes the name, emoji and initial balance', async () => {
    const account = await createAccount(input())

    const updated = await updateAccount(account, {
      name: 'Banco Nación',
      emoji: 'office_building',
      initialBalance: ars(-100),
    })

    expect(updated).toEqual({
      ...account,
      name: 'Banco Nación',
      emoji: 'office_building',
      initialBalance: ars(-100),
    })
  })

  it('rejects a repeated name and an initial balance in another currency', async () => {
    await createAccount(input({ name: 'Efectivo' }))
    const account = await createAccount(input())

    await expect(
      updateAccount(account, { name: 'efectivo', emoji: 'bank', initialBalance: ars(0) }),
    ).rejects.toThrow('Ya tenés una cuenta en pesos con ese nombre.')
    await expect(
      updateAccount(account, {
        name: 'Banco',
        emoji: 'bank',
        initialBalance: { amount: 0, currency: 'USD' },
      }),
    ).rejects.toThrow('No se pudo guardar la cuenta.')
  })
})

describe('deleteAccount and restoreAccount', () => {
  it('deletes an account without movements', async () => {
    const account = await createAccount(input())

    expect(await deleteAccount(account)).toBe('deleted')
    expect(await listAccounts()).toEqual([])
  })

  it('archives an account with movements, and restores it', async () => {
    const account = await createAccount(input())
    await spend(account, 100)

    expect(await deleteAccount(account)).toBe('archived')
    expect((await listAccounts())[0]?.archived).toBe(true)
    expect(await restoreAccount({ ...account, archived: true })).toEqual(account)
  })

  it('archives an account with transfers', async () => {
    const bank = await createAccount(input())
    const cash = await createAccount(input({ name: 'Efectivo' }))
    await createTransfer({
      fromAccountId: bank.id,
      toAccountId: cash.id,
      amount: ars(100),
      occurredOn: '2026-11-01',
      description: null,
    })

    expect(await deleteAccount(cash)).toBe('archived')
  })

  it('does not delete an archived account in use', async () => {
    const account = await createAccount(input())
    await spend(account, 100)
    await deleteAccount(account)

    await expect(deleteAccount({ ...account, archived: true })).rejects.toThrow(
      '«Banco» tiene movimientos, así que no se puede eliminar.',
    )
  })
})

describe('listAccountFlows and lastUsedAccountId', () => {
  it('returns every movement and transfer, with what balances need', async () => {
    const bank = await createAccount(input())
    const cash = await createAccount(input({ name: 'Efectivo' }))
    await spend(bank, 5000, '2026-09-15')
    await createTransfer({
      fromAccountId: bank.id,
      toAccountId: cash.id,
      amount: ars(1000),
      occurredOn: '2026-11-02',
      description: null,
    })

    expect(await listAccountFlows()).toEqual({
      movements: [
        { accountId: bank.id, kind: 'expense', amount: ars(5000), occurredOn: '2026-09-15' },
      ],
      transfers: [
        {
          fromAccountId: bank.id,
          toAccountId: cash.id,
          amount: ars(1000),
          occurredOn: '2026-11-02',
        },
      ],
    })
  })

  it('brings more movements than one page holds', async () => {
    const bank = await createAccount(input())
    const rows = Array.from({ length: PAGE_SIZE + 5 }, () => ({
      category_id: comida.id,
      account_id: bank.id,
      amount: 1,
      currency: 'ARS' as const,
      occurred_on: '2026-11-01',
    }))
    const { error } = await supabase.from('movements').insert(rows)
    if (error) throw error

    expect((await listAccountFlows()).movements).toHaveLength(PAGE_SIZE + 5)
  })

  it("is the last created movement's account, or null without movements", async () => {
    expect(await lastUsedAccountId()).toBeNull()

    const bank = await createAccount(input())
    const cash = await createAccount(input({ name: 'Efectivo' }))
    await spend(bank, 1, '2026-11-05')
    await spend(cash, 1, '2026-10-01')

    expect(await lastUsedAccountId()).toBe(cash.id)
  })
})

describe('isolation and errors', () => {
  it("does not list other users' accounts", async () => {
    const other = await otherUserClient()
    try {
      await other.client.from('accounts').insert({ name: 'Ajena', currency: 'ARS' })
      expect(await listAccounts()).toEqual([])
    } finally {
      await cleanUpUsers(other.credentials)
      user = await signInAsNewUser()
    }
  })

  it('reports errors in Spanish without a session', async () => {
    const account = await createAccount(input())
    await supabase.auth.signOut()

    await expect(listAccounts()).rejects.toThrow('No se pudieron cargar las cuentas.')
    await expect(listAccountFlows()).rejects.toThrow('No se pudieron calcular los saldos.')
    await expect(lastUsedAccountId()).rejects.toThrow('No se pudieron cargar las cuentas.')
    await expect(createAccount(input({ name: 'Otra' }))).rejects.toThrow(
      'No se pudo guardar la cuenta.',
    )
    await expect(deleteAccount(account)).rejects.toThrow(
      'No se pudo eliminar la cuenta. Probá de nuevo.',
    )
    await expect(restoreAccount(account)).rejects.toThrow(
      'No se pudo restaurar la cuenta. Probá de nuevo.',
    )
  })
})
