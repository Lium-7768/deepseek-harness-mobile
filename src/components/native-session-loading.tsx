import { makeSessionStyles } from '@/components/session-screen-styles'
import { SkeletonConversation } from '@/components/skeleton'
import { t as message } from '@/locale'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import { ActivityIndicator, Text, View } from 'react-native'

/**
 * Upright initial loading stage rendered while a newly opened or uncached session
 * fetches its bootstrap/history payload.
 */
export function SessionLoadingStage(): React.JSX.Element {
  const theme = useAppTheme()
  const s = useThemedStyles(makeSessionStyles)
  return (
    <View
      accessibilityLabel={message('conversation.loadingConversation')}
      accessibilityLiveRegion="polite"
      style={s.loadingStage}
      testID="session-loading-stage"
    >
      <View style={s.loadingHeaderPill}>
        <ActivityIndicator color={theme.colors.accent} size="small" />
        <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={s.loadingHeaderText}>
          {message('conversation.loadingConversation')}
        </Text>
      </View>
      <SkeletonConversation />
    </View>
  )
}

/**
 * Non-blocking floating pill rendered at the top of a cached transcript while
 * switching between conversations or syncing fresh updates in the background.
 */
export function SessionSyncingPill(): React.JSX.Element {
  const theme = useAppTheme()
  const s = useThemedStyles(makeSessionStyles)
  return (
    <View pointerEvents="none" style={s.syncingBarSlot} testID="session-syncing-pill">
      <View accessibilityLiveRegion="polite" style={s.syncingPill}>
        <ActivityIndicator color={theme.colors.accent} size="small" />
        <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={s.syncingPillText}>
          {message('conversation.syncingConversation')}
        </Text>
      </View>
    </View>
  )
}
