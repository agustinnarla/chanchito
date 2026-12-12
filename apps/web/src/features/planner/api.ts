import { createMonthlyApi } from '@chanchito/data'
import { supabase } from '@/lib/supabase'

export const monthlyApi = createMonthlyApi(supabase)
