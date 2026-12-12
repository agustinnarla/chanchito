import type { Account, Currency } from '@chanchito/core'
import { Pressable, StyleSheet, View } from 'react-native'
import { useTheme } from '@/theme/use-theme'
import { AppText } from './AppText'
import { CategoryEmoji } from './CategoryEmoji'

const SYMBOL: Record<Currency, string> = { ARS: '$', USD: 'US$' }

type Props = {
  accounts: readonly Account[]
  value: string
  onChange: (accountId: string) => void
  error?: string
}

/**
 * Accounts as chips with their emoji and currency (spec 015); one can be chosen. The movement's
 * amount is in the chosen account's currency.
 */
export function AccountPicker({ accounts, value, onChange, error }: Props) {
  const { colors } = useTheme()
  return (
    <View style={styles.wrap}>
      <View accessibilityRole="radiogroup" accessibilityLabel="Cuenta" style={styles.chips}>
        {accounts.map((account) => {
          const selected = account.id === value
          const name = account.archived ? `${account.name} (archivada)` : account.name
          const textColor = selected ? colors.activeForeground : colors.foreground
          return (
            <Pressable
              key={account.id}
              accessibilityRole="radio"
              accessibilityLabel={`${name}, en ${account.currency === 'ARS' ? 'pesos' : 'dólares'}`}
              accessibilityState={{ checked: selected }}
              onPress={() => onChange(account.id)}
              style={[styles.chip, { backgroundColor: selected ? colors.active : colors.surface }]}
            >
              <CategoryEmoji emoji={account.emoji} size={22} />
              <AppText size="caption" weight="semibold" color={textColor}>
                {name}
              </AppText>
              <AppText size="caption" color={selected ? textColor : colors.mutedForeground}>
                {SYMBOL[account.currency]}
              </AppText>
            </Pressable>
          )
        })}
      </View>
      {error && (
        <AppText size="caption" color={colors.destructive}>
          {error}
        </AppText>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: 999,
    paddingLeft: 8,
    paddingRight: 14,
  },
})
