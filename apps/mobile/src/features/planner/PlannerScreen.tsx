import { formatDate, formatSignedMoney, todayIso } from '@chanchito/core'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { Alert, AppState, ScrollView, View } from 'react-native'
import { useAuth } from '@/auth/auth-context'
import { AppText } from '@/components/AppText'
import { Button } from '@/components/Button'
import { IconButton } from '@/components/IconButton'
import { Screen } from '@/components/Screen'
import { monthlyApi } from '@/data/api'
import { useTheme } from '@/theme/use-theme'
import { Calendar } from './Calendar'
import { rulesQuery } from './queries'
import { wallet } from './wallet'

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
  const [state, setState] = useState(() => wallet?.read(user))
  const refresh = useCallback(() => setState(wallet?.read(user)), [user])
  useFocusEffect(
    useCallback(() => {
      refresh()
      const sub = AppState.addEventListener('change', (s) => {
        if (s === 'active') refresh()
      })
      return () => sub.remove()
    }, [refresh]),
  )
  const card = { padding: 16, borderRadius: 22, gap: 8, backgroundColor: colors.surfaceLow }
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <IconButton
          icon="close"
          label="Cerrar"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        />
        <AppText size="title" weight="bold">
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
            <AppText weight="bold">Movimientos mensuales</AppText>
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
            <AppText weight="bold">Galicia y Mercado Pago</AppText>
            <AppText muted>
              Android permite leer las notificaciones de todas las apps. Chanchito filtra las de
              estas dos billeteras y guarda en este teléfono hasta 100 avisos de pago en pesos con
              origen, fecha, importe y comercio cuando se reconoce. Revisalos antes de guardarlos
              para evitar duplicados.
            </AppText>
            {!wallet || !state ? (
              <AppText>Necesitás la versión de Android con el lector de pagos.</AppText>
            ) : (
              <>
                {(!state.enabled || !state.granted) && (
                  <Button
                    variant="tonal"
                    label="Activar lectura de pagos"
                    onPress={() => {
                      if (!user) return
                      wallet?.enable(user)
                      if (!state.granted) wallet?.settings()
                      refresh()
                    }}
                  />
                )}
                {state.enabled && (
                  <>
                    {state.granted && state.pending.length === 0 && (
                      <AppText muted>Sin pagos pendientes de revisión.</AppText>
                    )}
                    {state.pending.map((p) => (
                      <View key={p.id} style={card}>
                        <AppText weight="bold">
                          {p.merchant || p.source} · {formatDate(todayIso(new Date(p.timestamp)))}
                        </AppText>
                        <AppText mono>
                          {formatSignedMoney({ amount: -p.cents, currency: 'ARS' })}
                        </AppText>
                        <Button
                          label="Revisar pago"
                          onPress={() =>
                            router.push({ pathname: '/movimiento', params: { pago: p.id } })
                          }
                        />
                        <Button
                          label="Descartar"
                          variant="text"
                          onPress={() => {
                            wallet?.dismiss(user, p.id)
                            refresh()
                          }}
                        />
                      </View>
                    ))}
                    <Button
                      label="Desactivar y borrar pendientes"
                      variant="text"
                      onPress={() =>
                        Alert.alert(
                          '¿Borrar los pendientes?',
                          'La lectura se detendrá. Podés quitar el permiso en Android.',
                          [
                            { text: 'Volver', style: 'cancel' },
                            {
                              text: 'Desactivar',
                              onPress: () => {
                                wallet?.disablePayments()
                                refresh()
                              },
                            },
                          ],
                        )
                      }
                    />
                  </>
                )}
                {state.granted && (
                  <Button
                    label="Permisos de Android"
                    variant="text"
                    onPress={() => wallet?.settings()}
                  />
                )}
              </>
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  )
}
