import { currentMonth, formatMonthLabel, groupMovementsByDay, type Month } from '@chanchito/core'
import { useState } from 'react'
import { router, useIsFocused } from 'expo-router'
import {
  Image,
  ActivityIndicator,
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  View,
} from 'react-native'
import { useAuth } from '@/auth/auth-context'
import { BRAND_IMAGES } from '@/components/brand-images'
import { AppText } from '@/components/AppText'
import { Button } from '@/components/Button'
import { Icon } from '@/components/Icon'
import { IconButton } from '@/components/IconButton'
import { MonthNavigation } from '@/components/MonthNavigation'
import { Screen } from '@/components/Screen'
import { useMovements } from '@/features/movements/hooks'
import { MovementItem } from '@/features/movements/MovementItem'
import { useTheme } from '@/theme/use-theme'
import { wallet } from '@/features/planner/wallet'
import { WidgetSync } from '@/features/planner/Calendar'
import { MonthSummary } from './MonthSummary'

/** Inicio: one month at a time, with its result and its movements by day. */
export function HomeScreen() {
  const focused = useIsFocused()
  const { signOut, session } = useAuth()
  const { colors } = useTheme()
  const [month, setMonth] = useState<Month>(() => currentMonth())
  const movements = useMovements(month)
  const [refreshing, setRefreshing] = useState(false)

  async function refresh() {
    setRefreshing(true)
    await movements.refetch()
    setRefreshing(false)
  }

  const sections = (movements.data ? groupMovementsByDay(movements.data) : []).map((day) => ({
    key: day.date,
    title: day.label,
    data: day.movements,
  }))

  return (
    <Screen>
      {focused && session && wallet?.widgetEnabled?.(session.user.id) && (
        <WidgetSync user={session.user.id} />
      )}
      <SectionList
        sections={sections}
        keyExtractor={(movement) => movement.id}
        renderItem={({ item }) => (
          <MovementItem
            movement={item}
            onPress={() =>
              router.push({ pathname: '/movimiento', params: { id: item.id, mes: month } })
            }
          />
        )}
        renderSectionHeader={({ section }) => (
          <AppText
            accessibilityRole="header"
            size="caption"
            weight="semibold"
            muted
            style={[styles.day, { backgroundColor: colors.background }]}
          >
            {section.title}
          </AppText>
        )}
        stickySectionHeadersEnabled
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            colors={[colors.primary]}
            progressBackgroundColor={colors.surfaceLow}
          />
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.top}>
              <Image
                source={BRAND_IMAGES.chanchito}
                style={{ width: 36, height: 36 }}
                accessible={false}
              />
              <AppText size="title" weight="bold" style={{ flex: 1 }}>
                Chanchito
              </AppText>

              <IconButton icon="logout" label="Cerrar sesión" onPress={() => void signOut()} />
            </View>
            <View style={{ borderRadius: 26, backgroundColor: colors.surfaceLow, padding: 8 }}>
              <MonthNavigation month={month} onChange={setMonth} />
              {movements.data && movements.data.length > 0 && (
                <MonthSummary month={month} movements={movements.data} />
              )}
            </View>
            <Button
              label="Fijos y pagos"
              variant="tonal"
              icon="event"
              onPress={() => router.push('/plan')}
            />
          </View>
        }
        ListEmptyComponent={
          movements.isPending ? (
            <ActivityIndicator
              accessibilityLabel="Cargando movimientos…"
              color={colors.primary}
              style={styles.state}
            />
          ) : movements.isError ? (
            <View accessibilityRole="alert" style={styles.state}>
              <AppText color={colors.destructive}>{movements.error.message}</AppText>
              <Button label="Reintentar" variant="tonal" onPress={() => void movements.refetch()} />
            </View>
          ) : (
            <AppText muted style={styles.state}>
              No hay movimientos en {formatMonthLabel(month).toLowerCase()}.
            </AppText>
          )
        }
        contentContainerStyle={styles.content}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Nuevo movimiento"
        onPress={() => router.push('/movimiento')}
        android_ripple={{ color: colors.border }}
        style={[styles.fab, { backgroundColor: colors.active }]}
      >
        <Icon name="add" color={colors.activeForeground} />
        <AppText weight="semibold" color={colors.activeForeground}>
          Nuevo movimiento
        </AppText>
      </Pressable>
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: { paddingBottom: 96 },
  header: { gap: 8, paddingBottom: 8 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  day: { paddingTop: 12, paddingBottom: 8 },
  state: { paddingVertical: 32, gap: 12, alignItems: 'flex-start' },
  // Material 3 extended FAB, above the list's last row (content has room for it)
  fab: {
    position: 'absolute',
    right: 16,
    bottom: 16,
    minHeight: 56,
    borderRadius: 28,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    overflow: 'hidden',
  },
})
