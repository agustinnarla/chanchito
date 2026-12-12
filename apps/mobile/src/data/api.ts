import {
  createMonthlyApi,
  createAccountsApi,
  createCategoriesApi,
  createMovementsApi,
} from '@chanchito/data'
import { supabase } from '@/lib/supabase'

/** The data layer on the app's Supabase client. Tests replace this module with a fake. */
export const accountsApi = createAccountsApi(supabase)
export const categoriesApi = createCategoriesApi(supabase)
export const movementsApi = createMovementsApi(supabase)
export const monthlyApi = createMonthlyApi(supabase)
