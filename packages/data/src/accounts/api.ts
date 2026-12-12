import {
  accountNameKey,
  AccountEmojiSchema,
  AccountInputSchema,
  AccountNameSchema,
  MoneySchema,
  type Account,
  type AccountFlows,
  type AccountInput,
  type Currency,
  type Money,
} from '@chanchito/core'
import type { z } from 'zod'
import type { Client } from '../client'
import { PG_FOREIGN_KEY_VIOLATION, PG_UNIQUE_VIOLATION } from '../categories/errors'
import type { Tables } from '../database.types'
import { fetchAll } from '../paginate'
import { ACCOUNT_SAVE_ERROR, AccountError, duplicateAccountNameError } from './errors'

const COLUMNS = 'id, name, emoji, currency, initial_balance, archived_at'

type AccountRow = Pick<
  Tables<'accounts'>,
  'id' | 'name' | 'emoji' | 'currency' | 'initial_balance' | 'archived_at'
>

const toAccount = (row: AccountRow): Account => ({
  id: row.id,
  name: row.name,
  emoji: row.emoji,
  currency: row.currency,
  initialBalance: { amount: row.initial_balance, currency: row.currency },
  archived: row.archived_at !== null,
})

export type AccountChanges = { name: string; emoji: string; initialBalance: Money }

export type AccountsApi = ReturnType<typeof createAccountsApi>

/** The accounts data layer (spec 015), on the given Supabase client. */
export function createAccountsApi(supabase: Client) {
  /** All accounts, active and archived. */
  async function listAccounts(): Promise<Account[]> {
    const { data, error } = await supabase.from('accounts').select(COLUMNS)
    if (error) throw new AccountError('No se pudieron cargar las cuentas.')
    return data.map(toAccount)
  }

  /** Every movement and transfer, with just what balances need (the balance is computed). */
  async function listAccountFlows(): Promise<AccountFlows> {
    try {
      const [movements, transfers] = await Promise.all([
        fetchAll((from, to) =>
          supabase
            .from('movements')
            .select('id, account_id, amount, currency, occurred_on, category:categories(kind)')
            .order('id')
            .range(from, to),
        ),
        fetchAll((from, to) =>
          supabase
            .from('transfers')
            .select('id, from_account_id, to_account_id, amount, currency, occurred_on')
            .order('id')
            .range(from, to),
        ),
      ])
      return {
        movements: movements.map((m) => ({
          accountId: m.account_id,
          kind: m.category.kind,
          amount: { amount: m.amount, currency: m.currency },
          occurredOn: m.occurred_on,
        })),
        transfers: transfers.map((t) => ({
          fromAccountId: t.from_account_id,
          toAccountId: t.to_account_id,
          amount: { amount: t.amount, currency: t.currency },
          occurredOn: t.occurred_on,
        })),
      }
    } catch {
      throw new AccountError('No se pudieron calcular los saldos.')
    }
  }

  /** The account of the last movement created, to start the next one with it. */
  async function lastUsedAccountId(): Promise<string | null> {
    const { data, error } = await supabase
      .from('movements')
      .select('account_id')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (error) throw new AccountError('No se pudieron cargar las cuentas.')
    return data?.account_id ?? null
  }

  /** Validates and normalizes the input, then creates the account. */
  async function createAccount(input: AccountInput): Promise<Account> {
    const parsed = parseOrThrow(AccountInputSchema, input)
    if (parsed.initialBalance.currency !== parsed.currency)
      throw new AccountError(ACCOUNT_SAVE_ERROR)
    const { data, error } = await supabase
      .from('accounts')
      .insert({
        name: parsed.name,
        emoji: parsed.emoji,
        currency: parsed.currency,
        initial_balance: parsed.initialBalance.amount,
      })
      .select(COLUMNS)
      .single()
    if (error) throw await saveError(error, parsed.name, parsed.currency)
    return toAccount(data)
  }

  /** Renames it, changes its emoji or its initial balance ("Ajustar saldo"); not its currency. */
  async function updateAccount(account: Account, changes: AccountChanges): Promise<Account> {
    const name = parseOrThrow(AccountNameSchema, changes.name)
    const emoji = parseOrThrow(AccountEmojiSchema, changes.emoji)
    const initialBalance = parseOrThrow(MoneySchema, changes.initialBalance)
    if (initialBalance.currency !== account.currency) throw new AccountError(ACCOUNT_SAVE_ERROR)
    const { data, error } = await supabase
      .from('accounts')
      .update({ name, emoji, initial_balance: initialBalance.amount })
      .eq('id', account.id)
      .select(COLUMNS)
      .single()
    if (error) throw await saveError(error, name, account.currency)
    return toAccount(data)
  }

  /**
   * Deletes the account, or archives it if it has movements or transfers (the database blocks
   * deleting it). An archived account in use can't be deleted.
   */
  async function deleteAccount(account: Account): Promise<'deleted' | 'archived'> {
    const { error } = await supabase.from('accounts').delete().eq('id', account.id)
    if (!error) return 'deleted'

    if (error.code !== PG_FOREIGN_KEY_VIOLATION) {
      throw new AccountError('No se pudo eliminar la cuenta. Probá de nuevo.')
    }
    if (account.archived) {
      throw new AccountError(`«${account.name}» tiene movimientos, así que no se puede eliminar.`)
    }

    const { error: archiveError } = await supabase
      .from('accounts')
      .update({ archived_at: new Date().toISOString() })
      .eq('id', account.id)
    if (archiveError) throw new AccountError('No se pudo archivar la cuenta. Probá de nuevo.')
    return 'archived'
  }

  async function restoreAccount(account: Account): Promise<Account> {
    const { data, error } = await supabase
      .from('accounts')
      .update({ archived_at: null })
      .eq('id', account.id)
      .select(COLUMNS)
      .single()
    if (error) throw new AccountError('No se pudo restaurar la cuenta. Probá de nuevo.')
    return toAccount(data)
  }

  /** On a duplicate name, says whether the clashing account is archived. */
  async function saveError(
    error: { code: string },
    name: string,
    currency: Currency,
  ): Promise<AccountError> {
    if (error.code !== PG_UNIQUE_VIOLATION) return new AccountError(ACCOUNT_SAVE_ERROR)
    const { data } = await supabase.from('accounts').select(COLUMNS).eq('currency', currency)
    const clash = data?.find((row) => accountNameKey(row.name) === accountNameKey(name))
    return duplicateAccountNameError(currency, clash?.archived_at != null)
  }

  return {
    listAccounts,
    listAccountFlows,
    lastUsedAccountId,
    createAccount,
    updateAccount,
    deleteAccount,
    restoreAccount,
  }
}

/** Parses with Zod and turns the first issue into an AccountError. */
function parseOrThrow<T>(schema: z.ZodType<T, unknown>, value: unknown): T {
  const result = schema.safeParse(value)
  if (!result.success) {
    throw new AccountError(
      result.error.issues[0]?.message ?? 'Algún dato de la cuenta no es válido.',
    )
  }
  return result.data
}
