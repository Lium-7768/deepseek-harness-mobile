import { tapFeedback } from '@/components/haptics'
import { NativeIcon } from '@/components/native-icon'
import { buildPromptOutline, type TranscriptOutlineItem } from '@/components/session-search-logic'
import type { TranscriptListEntry } from '@/hooks/use-conversation-transcript'
import { format, t as message } from '@/locale'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import { useEffect, useMemo, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

/**
 * Steps through chronological user prompt outline items in older (`-1`) or newer (`+1`) direction.
 *
 * When no cursor is active yet (`currentCursor === undefined`), stepping older (`-1`) jumps to the
 * most recent user prompt (`prompts.length - 1`), while stepping newer (`+1`) returns `undefined`
 * so the caller pins straight back to the bottom of the transcript.
 */
export function stepPromptCursor(
  prompts: readonly TranscriptOutlineItem[],
  currentCursor: number | undefined,
  direction: -1 | 1,
): number | undefined {
  if (prompts.length === 0) return undefined
  if (currentCursor === undefined) {
    return direction === -1 ? prompts.length - 1 : undefined
  }
  const next = currentCursor + direction
  if (next < 0) return 0
  if (next >= prompts.length) return undefined
  return next
}

export function NativeTurnStepperDock({
  invertedEntries,
  onJumpToEntry,
  onReturnToLatest,
  unreadBadge,
  visible,
}: {
  readonly invertedEntries: readonly TranscriptListEntry[]
  readonly onJumpToEntry: (target: { entryKey: string; invertedIndex: number }) => void
  readonly onReturnToLatest: () => void
  readonly unreadBadge: string | undefined
  readonly visible: boolean
}): React.JSX.Element | null {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const [cursor, setCursor] = useState<number | undefined>(undefined)

  useEffect(() => {
    if (!visible) setCursor(undefined)
  }, [visible])

  const prompts = useMemo(() => (visible ? buildPromptOutline(invertedEntries) : []), [invertedEntries, visible])

  if (!visible) return null

  const canStepOlder = prompts.length > 0 && (cursor === undefined || cursor > 0)

  const handleStepOlder = (): void => {
    const next = stepPromptCursor(prompts, cursor, -1)
    if (next === undefined) return
    const target = prompts[next]
    if (!target) return
    tapFeedback()
    setCursor(next)
    onJumpToEntry({ entryKey: target.entryKey, invertedIndex: target.invertedIndex })
  }

  const handleReturnLatest = (): void => {
    tapFeedback()
    setCursor(undefined)
    onReturnToLatest()
  }

  const latestLabel =
    unreadBadge === undefined
      ? message('conversation.backToLatest')
      : `${message('conversation.backToLatest')}，${format('conversation.newMessages', { count: unreadBadge })}`

  return (
    <View pointerEvents="box-none" style={s.dock}>
      {prompts.length > 0 ? (
        <Pressable
          android_ripple={{ borderless: false }}
          accessibilityLabel={message('conversation.prevPromptTurn')}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canStepOlder }}
          disabled={!canStepOlder}
          onPress={handleStepOlder}
          style={({ pressed }) => [s.stepButton, !canStepOlder && s.disabled, pressed && canStepOlder && s.pressed]}
        >
          <NativeIcon
            name="chevron-up-outline"
            size={18}
            color={canStepOlder ? theme.colors.ink : theme.colors.inkFaint}
          />
        </Pressable>
      ) : null}
      <Pressable
        android_ripple={{ borderless: false }}
        accessibilityLabel={latestLabel}
        accessibilityRole="button"
        onPress={handleReturnLatest}
        style={({ pressed }) => [s.latestButton, pressed && s.pressed]}
      >
        <NativeIcon name="chevron-down-outline" size={20} color={theme.colors.ink} />
        {unreadBadge === undefined ? null : (
          <View style={s.badge}>
            <Text maxFontSizeMultiplier={1.2} style={s.badgeText}>
              {unreadBadge}
            </Text>
          </View>
        )}
      </Pressable>
    </View>
  )
}

const makeStyles = (theme: AppTheme) =>
  StyleSheet.create({
    dock: {
      alignItems: 'center',
      bottom: theme.spacing.md,
      gap: 8,
      position: 'absolute',
      right: theme.spacing.lg,
    },
    stepButton: {
      alignItems: 'center',
      backgroundColor: theme.colors.elevatedFill,
      borderColor: theme.colors.borderL3,
      borderRadius: theme.radius.pill,
      borderWidth: 1,
      height: 36,
      justifyContent: 'center',
      width: 36,
      ...theme.elevation.card,
    },
    latestButton: {
      alignItems: 'center',
      backgroundColor: theme.colors.elevatedFill,
      borderColor: theme.colors.borderL3,
      borderRadius: theme.radius.pill,
      borderWidth: 1,
      height: 40,
      justifyContent: 'center',
      width: 40,
      ...theme.elevation.card,
    },
    badge: {
      alignItems: 'center',
      backgroundColor: theme.colors.accent,
      borderRadius: theme.radius.pill,
      justifyContent: 'center',
      minWidth: 18,
      paddingHorizontal: 4,
      position: 'absolute',
      right: 26,
      top: -6,
    },
    badgeText: { color: theme.colors.onAccent, fontSize: 10, fontWeight: '600', lineHeight: 14 },
    disabled: { opacity: 0.45 },
    pressed: { backgroundColor: theme.colors.floatingHover },
  })
