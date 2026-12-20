import { NativeBrandMark } from '@/components/native-brand-mark'
import { t as message } from '@/locale'
import type { AppTheme } from '@/theme'
import { useThemedStyles } from '@/theme/hooks'
import { MONOSPACE_FONT } from '@/theme/platform'
import { StyleSheet, Text, View } from 'react-native'

const makeHeroStyles = (theme: AppTheme) =>
  StyleSheet.create({
    heroStage: {
      flex: 1,
      justifyContent: 'center',
      paddingHorizontal: 24,
    },
    hero: {
      alignItems: 'center',
      flexDirection: 'row',
      flexWrap: 'wrap',
      columnGap: 10,
      justifyContent: 'center',
      minHeight: 32,
      rowGap: 12,
    },
    heroLine: {
      flexWrap: 'wrap',
      rowGap: 4,
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'row',
      flexShrink: 1,
      columnGap: 7,
    },
    heroTitle: {
      flexShrink: 1,
      color: theme.colors.ink,
      fontSize: theme.typography.hero,
      fontWeight: '500',
      letterSpacing: 0,
      lineHeight: 32,
    },
    previewBadge: {
      alignSelf: 'flex-start',
      backgroundColor: theme.colors.accentSoft,
      borderColor: theme.colors.interactiveHover,
      borderRadius: theme.radius.pill,
      borderWidth: StyleSheet.hairlineWidth,
      color: theme.colors.accentSoftText,
      fontFamily: MONOSPACE_FONT,
      fontSize: 12,
      fontWeight: '500',
      lineHeight: 18,
      marginTop: 2,
      overflow: 'hidden',
      paddingHorizontal: 7,
      paddingTop: 1,
    },
  })

/**
 * Centered Desktop-parity hero rendered inside an empty provisional blank session.
 */
export function SessionEmptyHero(): React.JSX.Element {
  const s = useThemedStyles(makeHeroStyles)
  return (
    <View style={s.heroStage} testID="session-empty-hero">
      <View style={s.hero}>
        <NativeBrandMark size={34} />
        <View style={s.heroLine}>
          <Text style={s.heroTitle}>{message('workspace.heroTitle')}</Text>
          <Text style={s.previewBadge}>{message('workspace.heroPreview')}</Text>
        </View>
      </View>
    </View>
  )
}
