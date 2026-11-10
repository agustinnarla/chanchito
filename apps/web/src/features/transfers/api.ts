import { createTransfersApi } from '@chanchito/data'
import { supabase } from '@/lib/supabase'

export const { listTransfers, createTransfer, updateTransfer, deleteTransfer } =
  createTransfersApi(supabase)
