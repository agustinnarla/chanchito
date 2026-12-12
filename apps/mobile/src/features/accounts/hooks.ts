import { sortAccounts } from '@chanchito/core'
import { useQuery } from '@tanstack/react-query'
import { accountsApi } from '@/data/api'
import { queryKeys } from '@/lib/query-keys'

/** All accounts, active and archived, alphabetically. They're created and edited on the web. */
export function useAccounts() {
  return useQuery({
    queryKey: [...queryKeys.accounts, 'list'],
    queryFn: () => accountsApi.listAccounts(),
    select: sortAccounts,
  })
}

/** The last created movement's account, to start a new one with it. */
export function useLastUsedAccountId() {
  return useQuery({
    queryKey: [...queryKeys.accounts, 'last-used'],
    queryFn: () => accountsApi.lastUsedAccountId(),
  })
}
