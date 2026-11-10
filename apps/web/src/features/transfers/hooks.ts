import type { Month, TransferInput } from '@chanchito/core'
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { queryKeys } from '@/lib/query-keys'
import { createTransfer, deleteTransfer, listTransfers, updateTransfer } from './api'

export function transfersQuery(month: Month) {
  return queryOptions({
    queryKey: [...queryKeys.transfers, month],
    queryFn: () => listTransfers(month),
  })
}

/** A month's transfers; `enabled: false` skips them where they aren't shown (Inicio). */
export function useTransfers(month: Month, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({ ...transfersQuery(month), enabled })
}

/** Mutations refetch every month's transfers and the accounts' balances when they finish. */
function useInvalidateTransfers() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.transfers }),
      queryClient.invalidateQueries({ queryKey: [...queryKeys.accounts, 'flows'] }),
    ])
}

export function useCreateTransfer() {
  const invalidate = useInvalidateTransfers()
  return useMutation({
    mutationFn: (input: TransferInput) => createTransfer(input),
    onSettled: invalidate,
  })
}

export function useUpdateTransfer() {
  const invalidate = useInvalidateTransfers()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: TransferInput }) => updateTransfer(id, input),
    onSettled: invalidate,
  })
}

export function useDeleteTransfer() {
  const invalidate = useInvalidateTransfers()
  return useMutation({
    mutationFn: (id: string) => deleteTransfer(id),
    onSettled: invalidate,
  })
}
