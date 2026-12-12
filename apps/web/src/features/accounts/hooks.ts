import { sortAccounts, type Account, type AccountInput } from '@chanchito/core'
import type { AccountChanges } from '@chanchito/data'
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { queryKeys } from '@/lib/query-keys'
import {
  createAccount,
  deleteAccount,
  lastUsedAccountId,
  listAccountFlows,
  listAccounts,
  restoreAccount,
  updateAccount,
} from './api'

export function accountsQuery() {
  return queryOptions({ queryKey: [...queryKeys.accounts, 'list'], queryFn: listAccounts })
}

/** All accounts, active and archived, alphabetically. */
export function useAccounts() {
  return useQuery({ ...accountsQuery(), select: sortAccounts })
}

/** Every movement and transfer, to compute balances. */
export function useAccountFlows() {
  return useQuery({ queryKey: [...queryKeys.accounts, 'flows'], queryFn: listAccountFlows })
}

/** The last created movement's account, to start a new one with it. */
export function useLastUsedAccountId() {
  return useQuery({ queryKey: [...queryKeys.accounts, 'last-used'], queryFn: lastUsedAccountId })
}

/**
 * Mutations refetch the accounts when they finish, whether they worked or not. Movements and
 * transfers show their account's name and archived state, so they are refetched too.
 */
function useInvalidateAccounts() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.accounts }),
      queryClient.invalidateQueries({ queryKey: queryKeys.movements }),
      queryClient.invalidateQueries({ queryKey: queryKeys.transfers }),
    ])
}

export function useCreateAccount() {
  const invalidate = useInvalidateAccounts()
  return useMutation({
    mutationFn: (input: AccountInput) => createAccount(input),
    onSettled: invalidate,
  })
}

export function useUpdateAccount() {
  const invalidate = useInvalidateAccounts()
  return useMutation({
    mutationFn: ({ account, changes }: { account: Account; changes: AccountChanges }) =>
      updateAccount(account, changes),
    onSettled: invalidate,
  })
}

export function useDeleteAccount() {
  const invalidate = useInvalidateAccounts()
  return useMutation({
    mutationFn: (account: Account) => deleteAccount(account),
    onSettled: invalidate,
  })
}

export function useRestoreAccount() {
  const invalidate = useInvalidateAccounts()
  return useMutation({
    mutationFn: (account: Account) => restoreAccount(account),
    onSettled: invalidate,
  })
}
