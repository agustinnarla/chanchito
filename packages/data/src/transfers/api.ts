import { monthRange, type Month, type Transfer, type TransferInput } from '@chanchito/core'
import type { Client } from '../client'
import { toTransferSaveError, TransferError } from './errors'

const ACCOUNT = 'id, name, emoji, archived_at'
const COLUMNS = `id, amount, currency, occurred_on, description, created_at, from:accounts!transfers_from_account_fkey(${ACCOUNT}), to:accounts!transfers_to_account_fkey(${ACCOUNT})`

type AccountRow = { id: string; name: string; emoji: string; archived_at: string | null }

type TransferRow = {
  id: string
  amount: number
  currency: Transfer['amount']['currency']
  occurred_on: string
  description: string | null
  created_at: string
  from: AccountRow
  to: AccountRow
}

const toAccount = (row: AccountRow) => ({
  id: row.id,
  name: row.name,
  emoji: row.emoji,
  archived: row.archived_at !== null,
})

const toTransfer = (row: TransferRow): Transfer => ({
  id: row.id,
  from: toAccount(row.from),
  to: toAccount(row.to),
  amount: { amount: row.amount, currency: row.currency },
  occurredOn: row.occurred_on,
  description: row.description,
  createdAt: row.created_at,
})

const toRow = (input: TransferInput) => ({
  from_account_id: input.fromAccountId,
  to_account_id: input.toAccountId,
  amount: input.amount.amount,
  currency: input.amount.currency,
  occurred_on: input.occurredOn,
  description: input.description,
})

export type TransfersApi = ReturnType<typeof createTransfersApi>

/** The transfers data layer (spec 015), on the given Supabase client. */
export function createTransfersApi(supabase: Client) {
  /** Transfers of one month (unsorted). */
  async function listTransfers(month: Month): Promise<Transfer[]> {
    const { from, to } = monthRange(month)
    const { data, error } = await supabase
      .from('transfers')
      .select(COLUMNS)
      .gte('occurred_on', from)
      .lt('occurred_on', to)
    if (error) throw new TransferError('No se pudieron cargar las transferencias.')
    return data.map(toTransfer)
  }

  /** Creates a transfer. The input comes from `parseTransferForm`, already validated. */
  async function createTransfer(input: TransferInput): Promise<Transfer> {
    const { data, error } = await supabase
      .from('transfers')
      .insert(toRow(input))
      .select(COLUMNS)
      .single()
    if (error) throw toTransferSaveError(error)
    return toTransfer(data)
  }

  async function updateTransfer(id: string, input: TransferInput): Promise<Transfer> {
    const { data, error } = await supabase
      .from('transfers')
      .update(toRow(input))
      .eq('id', id)
      .select(COLUMNS)
      .single()
    if (error) throw toTransferSaveError(error)
    return toTransfer(data)
  }

  async function deleteTransfer(id: string): Promise<void> {
    const { error } = await supabase.from('transfers').delete().eq('id', id)
    if (error) throw new TransferError('No se pudo eliminar la transferencia. Probá de nuevo.')
  }

  return { listTransfers, createTransfer, updateTransfer, deleteTransfer }
}
