import type { MovementInput } from '@chanchito/core'
import type { Client } from '../client'

export function createMonthlyApi(client: Client) {
  return {
    async list() {
      const { data, error } = await client
        .from('monthly_rules')
        .select(
          'id,account_id,amount,currency,description,starts_on,next_on,category:categories(name,kind,archived_at),account:accounts(name,archived_at)',
        )
        .order('next_on')
      if (error) throw new Error('No se pudieron cargar los fijos.')
      return data
    },
    async schedule(input: MovementInput) {
      const { error } = await client.from('monthly_rules').insert({
        account_id: input.accountId,
        category_id: input.categoryId,
        amount: input.amount.amount,
        currency: input.amount.currency,
        description: input.description,
        starts_on: input.occurredOn,
      })
      if (error) throw new Error('No se pudo programar. Revisá la fecha y la conexión.')
    },
    async cancel(id: string) {
      const { error } = await client.from('monthly_rules').delete().eq('id', id)
      if (error) throw new Error('No se pudo cancelar el fijo.')
    },
  }
}
