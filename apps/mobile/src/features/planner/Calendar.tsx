import {
  addMonths,
  currentMonth,
  forecast,
  formatMonthLabel,
  formatDate,
  formatMoney,
  formatSignedMoney,
  monthOf,
  todayIso,
} from '@chanchito/core'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { AppText } from '@/components/AppText'
import { IconButton } from '@/components/IconButton'
import { Button } from '@/components/Button'
import { flowsQuery, rulesQuery } from './queries'
import { useAccounts } from '@/features/accounts/hooks'
import { useTheme } from '@/theme/use-theme'
import { wallet } from './wallet'

function usePlan(month: string) {
  const accounts = useAccounts()
  const rules = useQuery(rulesQuery)
  // When the server advances a rule, reload the movement it just posted too.
  const flows = useQuery({
    ...flowsQuery,
    queryKey: [...flowsQuery.queryKey, rules.data?.map((r) => [r.id, r.next_on])],
    enabled: !!rules.data,
  })
  const today = todayIso()
  const error = accounts.error || flows.error || rules.error
  const data =
    !error && accounts.data && flows.data && rules.data
      ? forecast(accounts.data, flows.data, rules.data, today, month)
      : null
  const daily =
    data && accounts.data?.some((a) => a.currency === 'ARS' && !a.archived)
      ? formatMoney({ amount: data.daily, currency: 'ARS' })
      : null
  return {
    data,
    error,
    daily,
    today,
    retry: () => {
      void accounts.refetch()
      void flows.refetch()
      void rules.refetch()
    },
  }
}

export function WidgetSync({ user }: { user: string }) {
  const { daily, today, error, data } = usePlan(currentMonth())
  const ready = Boolean(data || error)
  useEffect(() => {
    if (ready) wallet?.updateWidget(user, daily ?? '', today)
  }, [user, daily, today, ready])
  return null
}

export function Calendar({ user }: { user: string }) {
  const { colors } = useTheme()
  const start = currentMonth()
  const [month, setMonth] = useState(start)
  const { data, error, daily, today, retry } = usePlan(month)
  const [visible, setVisible] = useState(() => wallet?.widgetEnabled?.(user) ?? false)
  if (error)
    return (
      <>
        <Button label="Reintentar calendario" onPress={retry} />
        {visible && (
          <Button
            label="Ocultar importe del widget"
            onPress={() => {
              wallet?.setWidgetVisible(user, false)
              setVisible(false)
            }}
          />
        )}
      </>
    )
  if (!data) return <AppText muted>Calculando saldos…</AppText>
  const days = data.days.filter((d) => monthOf(d.date) === month)
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <IconButton
          icon="chevron_left"
          disabled={month <= start}
          label="Anterior"
          onPress={() => setMonth(addMonths(month, -1))}
        />
        <AppText weight="bold">{formatMonthLabel(month)}</AppText>
        <IconButton
          icon="chevron_right"
          disabled={month >= addMonths(start, 11)}
          label="Siguiente"
          onPress={() => setMonth(addMonths(month, 1))}
        />
      </View>
      {month === start && daily && (
        <View style={{ gap: 8, padding: 16, borderRadius: 22, backgroundColor: colors.surfaceLow }}>
          <AppText weight="bold">🐷 {daily} por día hasta fin de mes</AppText>
          <AppText muted>
            Estimación con el menor saldo previsto en pesos y los días restantes. No descuenta metas
            ni compras de bitcoin.
          </AppText>
        </View>
      )}
      {days.length === 0 && <AppText muted>No hay movimientos pendientes para este mes.</AppText>}
      {days.map(({ date, account, items, balance }) => (
        <View
          key={account.id + date}
          style={{ gap: 8, padding: 16, borderRadius: 22, backgroundColor: colors.surfaceLow }}
        >
          <AppText weight="bold">
            {formatDate(date)} · {account.name}
          </AppText>
          {items.map(({ label, amount }, index) => (
            <View key={index} style={{ flexDirection: 'row', gap: 8 }}>
              <AppText style={{ flex: 1 }}>{label}</AppText>
              <AppText mono color={amount > 0 ? colors.income : colors.foreground}>
                {formatSignedMoney({ amount, currency: account.currency })}
              </AppText>
            </View>
          ))}
          <AppText
            color={balance.amount < 0 ? colors.destructive : colors.foreground}
            weight="semibold"
          >
            {balance.amount < 0 ? '⚠ Saldo negativo' : 'Saldo al cierre'} · {formatMoney(balance)}
          </AppText>
        </View>
      ))}
      {wallet?.widgetEnabled && (
        <>
          <AppText muted>
            Agregá el widget de Chanchito desde la pantalla de inicio de Android. Si mostrás el
            importe, cualquiera que vea la pantalla podrá leerlo.
          </AppText>
          <Button
            variant="tonal"
            label={visible ? 'Ocultar importe del widget' : 'Mostrar estimado en el widget'}
            disabled={!visible && !daily}
            onPress={() => {
              wallet?.setWidgetVisible(user, !visible)
              if (!visible && daily) wallet?.updateWidget(user, daily, today)
              setVisible(!visible)
            }}
          />
        </>
      )}
    </View>
  )
}
