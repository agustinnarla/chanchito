import { formatMovementAmount, type Movement } from '@chanchito/core'
import { Pressable, StyleSheet, View } from 'react-native'
import { AppText } from '@/components/AppText'
import { CategoryEmoji } from '@/components/CategoryEmoji'
import { useTheme } from '@/theme/use-theme'

type Props = { movement: Movement; onPress: () => void }

/** A movement as a row: its category's emoji, name, description and signed amount. */
export function MovementItem({ movement, onPress }: Props) {
  const { colors } = useTheme()
  const { category } = movement
  const description = movement.description ?? 'Sin descripción'
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${category.name}, ${description}, ${formatMovementAmount(movement)}`}
      accessibilityHint="Abre el movimiento para editarlo o eliminarlo"
      onPress={onPress}
      android_ripple={{ color: colors.surfaceHigh }}
      style={[styles.row, { backgroundColor: colors.surfaceLow }]}
    >
      <View style={[styles.emoji, { backgroundColor: colors.surface }]}>
        <CategoryEmoji emoji={category.emoji} />
      </View>
      <View style={styles.text}>
        <AppText weight="semibold" numberOfLines={1}>
          {category.name}
          {category.archived && (
            <AppText size="caption" muted>
              {'  '}(archivada)
            </AppText>
          )}
        </AppText>
        <AppText size="caption" muted numberOfLines={1}>
          {description}
        </AppText>
      </View>
      <AppText
        mono
        weight="medium"
        color={category.kind === 'income' ? colors.income : undefined}
        numberOfLines={1}
        adjustsFontSizeToFit
        style={styles.amount}
      >
        {formatMovementAmount(movement)}
      </AppText>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    marginBottom: 5,
    borderRadius: 20,
    overflow: 'hidden',
  },
  emoji: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, minWidth: 0 },

  amount: { maxWidth: '47%' },
})
