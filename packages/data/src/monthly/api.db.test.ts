import type { TestCredentials } from '@chanchito/supabase/testing'
import { afterEach, it, expect } from 'vitest'
import { client, cleanUpUsers, otherUserClient, signInAsNewUser } from '../test/db'
import { createCategoriesApi } from '../categories/api'
import { createAccountsApi } from '../accounts/api'
import { createMonthlyApi } from './api'

let owner: TestCredentials | undefined
let stranger: TestCredentials | undefined
afterEach(async () => {
  await cleanUpUsers(owner, stranger)
})
it('keeps monthly rules private and rejects backdating and foreign references', async () => {
  owner = await signInAsNewUser()
  const other = await otherUserClient()
  stranger = other.credentials
  const api = createMonthlyApi(client)
  const isolated = createMonthlyApi(other.client)
  const category = await createCategoriesApi(client).createCategory({
    name: 'Servicios',
    kind: 'expense',
  })
  const account = await createAccountsApi(client).createAccount({
    name: 'Banco',
    currency: 'ARS',
    emoji: 'bank',
    initialBalance: { amount: 0, currency: 'ARS' },
  })
  const input = {
    categoryId: category.id,
    accountId: account.id,
    occurredOn: '2099-01-31',
    amount: { amount: 15000, currency: 'ARS' as const },
    description: null,
  }
  await expect(isolated.schedule(input)).rejects.toThrow()
  await expect(api.schedule({ ...input, occurredOn: '2000-01-01' })).rejects.toThrow()
  await api.schedule(input)
  const [rule] = await api.list()
  if (!rule) throw new Error('Missing monthly rule')
  expect(rule.next_on).toBe(input.occurredOn)
  expect(await isolated.list()).toEqual([])
  await isolated.cancel(rule.id)
  expect(await api.list()).toHaveLength(1)
  await api.cancel(rule.id)
  expect(await api.list()).toEqual([])
})
