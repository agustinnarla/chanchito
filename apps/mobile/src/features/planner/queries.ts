import { accountsApi, monthlyApi } from '@/data/api'
export const flowsQuery = { queryKey: ['accountFlows'], queryFn: accountsApi.listAccountFlows }
export const rulesQuery = {
  queryKey: ['monthly'],
  queryFn: monthlyApi.list,
  staleTime: 30000,
  refetchInterval: 60000,
}
