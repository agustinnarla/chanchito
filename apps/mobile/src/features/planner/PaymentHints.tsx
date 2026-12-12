import {
  addMonths,
  monthOf,
  parsePositiveAmount,
  reviewPayment,
  todayIso,
  type Category,
  type MovementFormValues,
} from '@chanchito/core'
import { useQuery } from '@tanstack/react-query'
import { View } from 'react-native'
import { AppText } from '@/components/AppText'
import { Button } from '@/components/Button'
import { useMovements } from '@/features/movements/hooks'
import type { Payment } from './wallet'
import { flowsQuery, rulesQuery } from './queries'

export function PaymentHints({
  values,
  categories,
  source,
  others,
  choose,
}: {
  values: MovementFormValues
  categories: Category[]
  source: string
  others: Payment[]
  choose: (id: string) => void
}) {
  const month = monthOf(values.occurredOn)
  const current = useMovements(month)
  const previous = useMovements(addMonths(month, -1))
  const earlier = useMovements(addMonths(month, -2))
  const flows = useQuery(flowsQuery)
  const rules = useQuery(rulesQuery)
  const money = parsePositiveAmount(values.amount, 'ARS')
  if (typeof money === 'string') return null
  const similar = others.some(
    (p) => p.cents === money.amount && todayIso(new Date(p.timestamp)) === values.occurredOn,
  )
  const history = [...(current.data ?? []), ...(previous.data ?? []), ...(earlier.data ?? [])]
  const hints = reviewPayment(
    history,
    flows.data ?? { movements: [], transfers: [] },
    rules.data ?? [],
    values.occurredOn,
    money.amount,
    values.accountId,
    values.description === source ? '' : values.description,
  )
  const category = categories.find(
    (c) => c.id === hints.categoryId && !c.archived && c.kind === 'expense',
  )
  const queries = [current, previous, earlier, flows, rules]
  return (
    <View style={{ gap: 8, marginBottom: 12 }}>
      {queries.some((q) => q.isError) ? (
        <AppText muted>No pude comprobar todas las coincidencias. Revisá el historial.</AppText>
      ) : (
        queries.some((q) => q.isPending) && <AppText muted>Buscando coincidencias…</AppText>
      )}
      {(similar || hints.duplicate || hints.fixed) && (
        <AppText accessibilityRole="alert" weight="bold">
          Posible duplicado.{' '}
          {hints.duplicate
            ? 'Ya hay un gasto con esa fecha e importe.'
            : hints.fixed
              ? 'Hay un fijo pendiente por ese importe y fecha.'
              : 'Hay otro aviso por el mismo importe y fecha.'}{' '}
          Si es el mismo pago, volvé y descartá el aviso.
        </AppText>
      )}
      {hints.transfer && (
        <AppText weight="bold">
          Puede ser una transferencia entre tus cuentas. Revisala antes de cargar un gasto.
        </AppText>
      )}
      {hints.recurring && !hints.fixed && (
        <AppText>
          🐷 Este importe se repitió los dos meses anteriores. Si es una suscripción, podés
          programarla desde el próximo vencimiento en Fijos y pagos.
        </AppText>
      )}
      {category && !values.categoryId && (
        <Button
          variant="tonal"
          label={'Usar categoría habitual · ' + category.name}
          onPress={() => choose(category.id)}
        />
      )}
    </View>
  )
}
