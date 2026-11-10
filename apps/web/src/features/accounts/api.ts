import { createAccountsApi } from '@chanchito/data'
import { supabase } from '@/lib/supabase'

export const {
  listAccounts,
  listAccountFlows,
  lastUsedAccountId,
  createAccount,
  updateAccount,
  deleteAccount,
  restoreAccount,
} = createAccountsApi(supabase)
