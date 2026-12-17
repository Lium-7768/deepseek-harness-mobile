import { tapFeedback } from '@/components/haptics'
import { NativeIcon } from '@/components/native-icon'
import { searchTranscriptEntries } from '@/components/session-search-logic'
import type { TranscriptListEntry } from '@/hooks/use-conversation-transcript'
import { format, t as message } from '@/locale'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'

export function stepFindMatchIndex(current: number, total: number, delta: -1 | 1): number {
  if (total <= 0) return 0
  return (((current + delta) % total) + total) % total
}

export function NativeSessionFindBar({
  hasMoreHistory,
  invertedEntries,
  loadingMoreHistory,
  onClose,
  onJumpToMatch,
  onLoadOlder,
  open,
}: {
  readonly hasMoreHistory: boolean
  readonly invertedEntries: readonly TranscriptListEntry[]
  readonly loadingMoreHistory: boolean
  readonly onClose: () => void
  readonly onJumpToMatch: (target: { entryKey: string; invertedIndex: number }) => void
  readonly onLoadOlder: () => void
  readonly open: boolean
}): React.JSX.Element | null {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const autoLoadCountRef = useRef(0)
  const lastJumpedSignatureRef = useRef<string | undefined>(undefined)

  useEffect(() => {
    if (!open) {
      setQuery('')
      setActiveIndex(0)
      autoLoadCountRef.current = 0
      lastJumpedSignatureRef.current = undefined
    }
  }, [open])

  const matches = useMemo(
    () => (open && query.trim().length > 0 ? searchTranscriptEntries(invertedEntries, query) : []),
    [invertedEntries, open, query],
  )

  const safeIndex = matches.length === 0 ? 0 : Math.min(activeIndex, matches.length - 1)

  useEffect(() => {
    if (!open) return
    const trimmed = query.trim()
    if (trimmed.length < 2) return
    if (matches.length === 0 && hasMoreHistory && !loadingMoreHistory && autoLoadCountRef.current < 3) {
      autoLoadCountRef.current += 1
      onLoadOlder()
    }
  }, [hasMoreHistory, loadingMoreHistory, matches.length, onLoadOlder, open, query])

  useEffect(() => {
    if (!open || matches.length === 0) return
    const target = matches[safeIndex]
    if (!target) return
    const sig = `${query.trim().toLowerCase()}::${target.entryKey}::${String(safeIndex)}`
    if (lastJumpedSignatureRef.current === sig) return
    lastJumpedSignatureRef.current = sig
    onJumpToMatch({ entryKey: target.entryKey, invertedIndex: target.invertedIndex })
  }, [matches, onJumpToMatch, open, query, safeIndex])

  if (!open) return null

  const step = (delta: -1 | 1): void => {
    if (matches.length === 0) {
      if (hasMoreHistory && !loadingMoreHistory) onLoadOlder()
      return
    }
    const next = stepFindMatchIndex(safeIndex, matches.length, delta)
    setActiveIndex(next)
    const target = matches[next]
    if (target) {
      tapFeedback()
      lastJumpedSignatureRef.current = `${query.trim().toLowerCase()}::${target.entryKey}::${String(next)}`
      onJumpToMatch({ entryKey: target.entryKey, invertedIndex: target.invertedIndex })
    }
  }

  const hasQuery = query.trim().length > 0

  return (
    <View style={s.bar}>
      <View style={s.inputShell}>
        <NativeIcon color={theme.colors.inkTertiary} name="search-outline" size={15} />
        <TextInput
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
          onChangeText={(next) => {
            setQuery(next)
            setActiveIndex(0)
            autoLoadCountRef.current = 0
            lastJumpedSignatureRef.current = undefined
          }}
          onSubmitEditing={() => step(1)}
          placeholder={message('conversation.findPlaceholder')}
          placeholderTextColor={theme.colors.inkFaint}
          returnKeyType="search"
          style={s.input}
          value={query}
        />
        {loadingMoreHistory ? (
          <ActivityIndicator color={theme.colors.accent} size="small" />
        ) : hasQuery ? (
          <Text style={[s.counter, matches.length === 0 && s.counterEmpty]}>
            {matches.length > 0
              ? format('conversation.findCounter', { current: safeIndex + 1, total: matches.length })
              : message('conversation.findNoMatch')}
          </Text>
        ) : null}
      </View>
      <Pressable
        accessibilityLabel={message('conversation.findPrev')}
        accessibilityRole="button"
        disabled={!hasQuery || (matches.length === 0 && !hasMoreHistory)}
        hitSlop={6}
        onPress={() => step(-1)}
        style={({ pressed }) => [
          s.navBtn,
          (!hasQuery || (matches.length === 0 && !hasMoreHistory)) && s.navBtnDisabled,
          pressed && s.pressed,
        ]}
      >
        <NativeIcon color={theme.colors.ink} name="chevron-up-outline" size={17} />
      </Pressable>
      <Pressable
        accessibilityLabel={message('conversation.findNext')}
        accessibilityRole="button"
        disabled={!hasQuery || (matches.length === 0 && !hasMoreHistory)}
        hitSlop={6}
        onPress={() => step(1)}
        style={({ pressed }) => [
          s.navBtn,
          (!hasQuery || (matches.length === 0 && !hasMoreHistory)) && s.navBtnDisabled,
          pressed && s.pressed,
        ]}
      >
        <NativeIcon color={theme.colors.ink} name="chevron-down-outline" size={17} />
      </Pressable>
      <Pressable
        accessibilityLabel={message('conversation.findClose')}
        accessibilityRole="button"
        hitSlop={6}
        onPress={() => {
          tapFeedback()
          onClose()
        }}
        style={({ pressed }) => [s.navBtn, pressed && s.pressed]}
      >
        <NativeIcon color={theme.colors.inkMuted} name="close-outline" size={18} />
      </Pressable>
    </View>
  )
}

const makeStyles = (theme: AppTheme) =>
  StyleSheet.create({
    bar: {
      alignItems: 'center',
      backgroundColor: theme.colors.surface,
      borderBottomColor: theme.colors.border,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      gap: 4,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    inputShell: {
      alignItems: 'center',
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: theme.radius.md,
      flex: 1,
      flexDirection: 'row',
      gap: 6,
      minHeight: 36,
      paddingHorizontal: 10,
    },
    input: {
      color: theme.colors.ink,
      flex: 1,
      fontSize: 14,
      paddingVertical: 6,
    },
    counter: {
      color: theme.colors.inkMuted,
      fontSize: 12,
      fontVariant: ['tabular-nums'],
      lineHeight: 16,
    },
    counterEmpty: { color: theme.colors.danger },
    navBtn: { alignItems: 'center', height: 34, justifyContent: 'center', width: 32 },
    navBtnDisabled: { opacity: 0.35 },
    pressed: { opacity: 0.6 },
  })
