import { formatDate, formatSignedMoney } from '@chanchito/core'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useState } from 'react'
import { Alert, ScrollView, View } from 'react-native'
import { useAuth } from '@/auth/auth-context'
import { AppText } from '@/components/AppText'
import { Button } from '@/components/Button'
import { IconButton } from '@/components/IconButton'
import { Screen } from '@/components/Screen'
import { monthlyApi } from '@/data/api'
import { useTheme } from '@/theme/use-theme'
import { Calendar } from './Calendar'
import { PaymentReader } from './PaymentReader'
import { rulesQuery } from './queries'

export function PlannerScreen() {
  const { colors } = useTheme()
  const user = useAuth().session?.user.id ?? ''
  const client = useQueryClient()
  const rules = useQuery(rulesQuery)
  const [calendar, setCalendar] = useState(false)
  const cancel = useMutation({
    mutationFn: monthlyApi.cancel,
    onSuccess: () => client.invalidateQueries({ queryKey: ['monthly'] }),
  })
  const card = { padding: 16, borderRadius: 22, gap: 8, backgroundColor: colors.surfaceLow }
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <IconButton
          icon="close"
          label="Cerrar"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        />
        <AppText accessibilityRole="header" size="title" weight="bold" style={{ flexShrink: 1 }}>
          Fijos y pagos
        </AppText>
      </View>
      <ScrollView contentContainerStyle={{ gap: 14, paddingVertical: 16 }}>
        <Button
          label={calendar ? 'Volver a fijos y pagos' : 'Calendario financiero'}
          variant="tonal"
          icon="event"
          onPress={() => setCalendar(!calendar)}
        />
        {calendar ? (
          <Calendar user={user} />
        ) : (
          <>
            <AppText accessibilityRole="header" weight="bold">
              Movimientos mensuales
            </AppText>
            <Button
              label="Programar un fijo"
              icon="event"
              onPress={() => router.push({ pathname: '/movimiento', params: { fijo: '1' } })}
            />
            {rules.isPending && <AppText muted>Cargando fijos…</AppText>}
            {rules.error && (
              <Button
                variant="tonal"
                label="Reintentar carga de fijos"
                onPress={() => void rules.refetch()}
              />
            )}
            {cancel.error && (
              <AppText accessibilityRole="alert" color={colors.destructive}>
                {cancel.error.message}
              </AppText>
            )}
            {rules.data?.length === 0 && (
              <AppText muted>
                Programá tu sueldo, alquiler o servicios para que se registren solos.
              </AppText>
            )}
            {rules.data?.map((r) => {
              const income = r.category.kind === 'income'
              const paused = r.category.archived_at || r.account.archived_at
              return (
                <View key={r.id} style={card}>
                  <AppText weight="bold">{r.description || r.category.name}</AppText>
                  <AppText mono color={income ? colors.income : colors.foreground}>
                    {formatSignedMoney({
                      amount: income ? r.amount : -r.amount,
                      currency: r.currency,
                    })}
                  </AppText>
                  <AppText muted>
                    {r.category.name} · {r.account.name} · Día {Number(r.starts_on.slice(-2))}
                  </AppText>
                  <AppText>
                    {paused
                      ? 'Pausado por cuenta o categoría archivada'
                      : 'Próxima fecha · ' + formatDate(r.next_on)}
                  </AppText>
                  <Button
                    variant="text"
                    disabled={cancel.isPending}
                    label="Dejar de repetir"
                    onPress={() =>
                      Alert.alert(
                        '¿Cancelar este fijo?',
                        'Los movimientos ya registrados se conservan.',
                        [
                          { text: 'Volver', style: 'cancel' },
                          {
                            text: 'Cancelar fijo',
                            style: 'destructive',
                            onPress: () => cancel.mutate(r.id),
                          },
                        ],
                      )
                    }
                  />
                </View>
              )
            })}
            <PaymentReader key={user} user={user} />
          </>
        )}
      </ScrollView>
    </Screen>
  )
}
