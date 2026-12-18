import { tapFeedback } from '@/components/haptics'
import { appendWorkspaceReferenceToDraft } from '@/components/markdown-inline-path'
import { NativeIcon } from '@/components/native-icon'
import {
  computeDiffHunkStartIndices,
  filterNumberedDiffLines,
  formatToolChangeAsPatch,
  numberDiffLines,
  type ToolFileChange,
} from '@/components/tool-diff-logic'
import { format, t as message } from '@/locale'
import { useComposerDraftStore } from '@/state/composer-drafts'
import { wrapTextAsCodeBlock } from '@/state/quick-prompts'
import { showSnackbar } from '@/state/snackbar'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import { MONOSPACE_FONT } from '@/theme/platform'
import { FIXED_GEOMETRY_FONT_CAP } from '@/theme/text-scale'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

const APPROX_ROW_HEIGHT = 22

export function NativeDiffPreviewSheet({
  change,
  draftScope,
  onClose,
  onOpenFile,
  open,
}: {
  change: ToolFileChange
  draftScope?: string
  onClose: () => void
  onOpenFile?: (path: string) => void
  open: boolean
}): React.JSX.Element | null {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const [wrapLines, setWrapLines] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [activeHunkCursor, setActiveHunkCursor] = useState(0)
  const scrollRef = useRef<ScrollView | null>(null)

  useEffect(() => {
    if (!open) {
      setSearchOpen(false)
      setSearchQuery('')
      setActiveHunkCursor(0)
    }
  }, [open])

  const numbered = useMemo(() => (open ? numberDiffLines(change.lines) : []), [change.lines, open])
  const hunkIndices = useMemo(() => computeDiffHunkStartIndices(numbered), [numbered])
  const visibleLines = useMemo(
    () => (searchOpen ? filterNumberedDiffLines(numbered, searchQuery) : numbered),
    [numbered, searchOpen, searchQuery],
  )
  const minWidthStyle = useMemo(() => StyleSheet.create({ column: { minWidth: Math.max(width - 24, 320) } }), [width])

  if (!open) return null

  const activeHunkRowIndex = !searchOpen || searchQuery.trim() === '' ? hunkIndices[activeHunkCursor] : undefined

  const stepHunk = (delta: -1 | 1): void => {
    if (hunkIndices.length === 0) return
    const nextCursor = (activeHunkCursor + delta + hunkIndices.length) % hunkIndices.length
    setActiveHunkCursor(nextCursor)
    const rowIdx = hunkIndices[nextCursor] ?? 0
    tapFeedback()
    scrollRef.current?.scrollTo?.({ animated: true, y: Math.max(0, rowIdx * APPROX_ROW_HEIGHT - 28) })
  }

  const copyPatch = async (): Promise<void> => {
    try {
      const clip = await import('expo-clipboard')
      await clip.setStringAsync(formatToolChangeAsPatch(change))
      tapFeedback()
      showSnackbar(message('tool.diffCopiedToast'))
    } catch {
      // Clipboard unavailability does not interrupt diff review.
    }
  }

  const citeInChat = (): void => {
    if (!draftScope) return
    const store = useComposerDraftStore.getState()
    const current = store.drafts[draftScope] ?? ''
    if (change.path === 'diff.patch') {
      const block = wrapTextAsCodeBlock(formatToolChangeAsPatch(change))
      const next = current.trim() === '' ? `${block}\n` : `${current.trimEnd()}\n\n${block}\n`
      store.setDraft(draftScope, next)
    } else {
      const firstChanged = numbered.find((row) => row.kind !== 'context')
      const targetLine = firstChanged?.newLine ?? firstChanged?.oldLine
      store.setDraft(draftScope, appendWorkspaceReferenceToDraft(current, change.path, targetLine))
    }
    tapFeedback()
    showSnackbar(message('conversation.deliverableCitedToast'))
    onClose()
  }

  const linesBody = (
    <View style={[s.linesColumn, !wrapLines && minWidthStyle.column]}>
      {visibleLines.map((line, index) => {
        const isAdded = line.kind === 'added'
        const isRemoved = line.kind === 'removed'
        const isFocusedHunk = activeHunkRowIndex === index && hunkIndices.length > 1
        const lineLabel = String(line.newLine ?? line.oldLine ?? index + 1)
        const sign = isAdded ? '+' : isRemoved ? '-' : ' '
        return (
          <View
            key={index}
            style={[s.row, isAdded ? s.addedRow : isRemoved ? s.removedRow : null, isFocusedHunk && s.focusedHunkRow]}
          >
            <Text maxFontSizeMultiplier={FIXED_GEOMETRY_FONT_CAP} style={s.gutterText}>
              {lineLabel}
            </Text>
            <Text
              maxFontSizeMultiplier={FIXED_GEOMETRY_FONT_CAP}
              style={[s.signText, isAdded ? s.addedText : isRemoved ? s.removedText : null]}
            >
              {sign}
            </Text>
            <Text
              selectable
              style={[
                s.codeText,
                wrapLines && s.codeTextWrapped,
                isAdded ? s.addedText : isRemoved ? s.removedText : null,
              ]}
            >
              {line.text === '' ? ' ' : line.text}
            </Text>
          </View>
        )
      })}
    </View>
  )

  return (
    <Modal animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet" visible={open}>
      <View style={s.root}>
        <View style={s.header}>
          <View style={s.titleWrap}>
            <Text numberOfLines={1} style={s.title}>
              {change.path}
            </Text>
            <View style={s.statRow}>
              <Text style={s.stat}>{format('tool.diffStat', { added: change.added, removed: change.removed })}</Text>
              {hunkIndices.length > 1 ? (
                <Text style={s.hunkBadge}>
                  {format('tool.diffHunkPosition', { current: activeHunkCursor + 1, total: hunkIndices.length })}
                </Text>
              ) : null}
            </View>
          </View>
          <View style={s.actions}>
            <Pressable
              accessibilityLabel={message('tool.diffCopyPatch')}
              accessibilityRole="button"
              hitSlop={6}
              onPress={() => void copyPatch()}
              style={({ pressed }) => [s.iconBtn, pressed && s.pressed]}
            >
              <NativeIcon name="copy-outline" size={16} color={theme.colors.inkMuted} />
            </Pressable>
            <Pressable
              accessibilityLabel={message('common.close')}
              accessibilityRole="button"
              hitSlop={8}
              onPress={onClose}
              style={({ pressed }) => [s.iconBtn, pressed && s.pressed]}
            >
              <NativeIcon name="close-outline" size={18} color={theme.colors.ink} />
            </Pressable>
          </View>
        </View>
        <View style={s.toolbar}>
          {hunkIndices.length > 1 ? (
            <>
              <Pressable
                accessibilityLabel={message('tool.diffPrevHunk')}
                accessibilityRole="button"
                hitSlop={6}
                onPress={() => stepHunk(-1)}
                style={({ pressed }) => [s.iconBtn, pressed && s.pressed]}
              >
                <NativeIcon name="chevron-up-outline" size={15} color={theme.colors.inkMuted} />
              </Pressable>
              <Pressable
                accessibilityLabel={message('tool.diffNextHunk')}
                accessibilityRole="button"
                hitSlop={6}
                onPress={() => stepHunk(1)}
                style={({ pressed }) => [s.iconBtn, pressed && s.pressed]}
              >
                <NativeIcon name="chevron-down-outline" size={15} color={theme.colors.inkMuted} />
              </Pressable>
            </>
          ) : null}
          <Pressable
            accessibilityLabel={message('tool.diffSearchToggle')}
            accessibilityRole="button"
            accessibilityState={{ selected: searchOpen }}
            hitSlop={6}
            onPress={() => {
              tapFeedback()
              setSearchOpen((prev) => !prev)
            }}
            style={({ pressed }) => [s.iconBtn, searchOpen && s.iconBtnActive, pressed && s.pressed]}
          >
            <NativeIcon
              name="search-outline"
              size={15}
              color={searchOpen ? theme.colors.accent : theme.colors.inkMuted}
            />
          </Pressable>
          <Pressable
            accessibilityLabel={message('tool.diffWrapToggle')}
            accessibilityRole="button"
            accessibilityState={{ selected: wrapLines }}
            hitSlop={6}
            onPress={() => {
              tapFeedback()
              setWrapLines((prev) => !prev)
            }}
            style={({ pressed }) => [s.iconBtn, wrapLines && s.iconBtnActive, pressed && s.pressed]}
          >
            <NativeIcon
              name={wrapLines ? 'wrap-fill' : 'nowrap-fill'}
              size={15}
              color={wrapLines ? theme.colors.accent : theme.colors.inkMuted}
            />
          </Pressable>
          {onOpenFile ? (
            <Pressable
              accessibilityLabel={message('tool.openFilePreview')}
              accessibilityRole="button"
              hitSlop={6}
              onPress={() => {
                tapFeedback()
                onClose()
                onOpenFile(change.path)
              }}
              style={({ pressed }) => [s.iconBtn, pressed && s.pressed]}
            >
              <NativeIcon name="deliver-doc" size={15} color={theme.colors.inkMuted} />
            </Pressable>
          ) : null}
          {draftScope ? (
            <Pressable
              accessibilityLabel={message('tool.diffCiteInChat')}
              accessibilityRole="button"
              hitSlop={6}
              onPress={citeInChat}
              style={({ pressed }) => [s.citeBtn, pressed && s.pressed]}
            >
              <Text style={s.citeText}>{message('tool.diffCiteInChat')}</Text>
            </Pressable>
          ) : null}
        </View>
        {searchOpen ? (
          <View style={s.searchBar}>
            <NativeIcon color={theme.colors.inkTertiary} name="search-outline" size={15} />
            <TextInput
              accessibilityLabel={message('tool.diffSearchPlaceholder')}
              autoCapitalize="none"
              autoCorrect={false}
              autoFocus
              onChangeText={setSearchQuery}
              placeholder={message('tool.diffSearchPlaceholder')}
              placeholderTextColor={theme.colors.inkFaint}
              style={s.searchInput}
              value={searchQuery}
            />
            {searchQuery !== '' ? (
              <Pressable
                accessibilityLabel={message('common.close')}
                accessibilityRole="button"
                hitSlop={6}
                onPress={() => setSearchQuery('')}
              >
                <NativeIcon color={theme.colors.inkTertiary} name="close-fill" size={15} />
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {visibleLines.length === 0 && numbered.length > 0 ? (
          <View style={s.emptyWrap}>
            <Text style={s.emptyText}>{message('tool.diffSearchEmpty')}</Text>
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={[s.verticalScroll, { paddingBottom: Math.max(24, insets.bottom + 12) }]}
            ref={scrollRef}
            style={s.flex}
          >
            {wrapLines ? (
              linesBody
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator>
                {linesBody}
              </ScrollView>
            )}
          </ScrollView>
        )}
      </View>
    </Modal>
  )
}

const makeStyles = (theme: AppTheme) =>
  StyleSheet.create({
    root: { backgroundColor: theme.colors.background, flex: 1 },
    flex: { flex: 1 },
    header: {
      alignItems: 'center',
      borderBottomColor: theme.colors.border,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    titleWrap: { flex: 1, gap: 2, minWidth: 0 },
    title: {
      color: theme.colors.ink,
      fontFamily: MONOSPACE_FONT,
      fontSize: 13,
      fontWeight: '600',
      lineHeight: 18,
    },
    statRow: { alignItems: 'center', flexDirection: 'row', gap: 8 },
    stat: { color: theme.colors.inkTertiary, fontFamily: MONOSPACE_FONT, fontSize: 11, lineHeight: 16 },
    hunkBadge: { color: theme.colors.accentText, fontSize: 11, fontWeight: '500', lineHeight: 16 },
    actions: { alignItems: 'center', flexDirection: 'row', gap: 6 },
    toolbar: {
      alignItems: 'center',
      borderBottomColor: theme.colors.borderHairline,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    iconBtn: {
      alignItems: 'center',
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: theme.radius.control,
      height: 36,
      justifyContent: 'center',
      width: 36,
    },
    iconBtnActive: { backgroundColor: theme.colors.accentSoft },
    citeBtn: {
      alignItems: 'center',
      backgroundColor: theme.colors.accentSoft,
      borderRadius: theme.radius.control,
      height: 36,
      justifyContent: 'center',
      marginLeft: 'auto',
      paddingHorizontal: 12,
    },
    citeText: { color: theme.colors.accentText, fontSize: 12, fontWeight: '600', lineHeight: 16 },
    searchBar: {
      alignItems: 'center',
      backgroundColor: theme.colors.surfaceMuted,
      borderBottomColor: theme.colors.borderHairline,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 7,
    },
    searchInput: { color: theme.colors.ink, flex: 1, fontSize: 13, lineHeight: 18, paddingVertical: 2 },
    emptyWrap: { alignItems: 'center', flex: 1, justifyContent: 'center', paddingHorizontal: 24 },
    emptyText: { color: theme.colors.inkMuted, fontSize: 13, lineHeight: 20 },
    verticalScroll: { paddingVertical: 8 },
    linesColumn: { paddingHorizontal: 8 },
    row: {
      alignItems: 'flex-start',
      borderLeftColor: 'transparent',
      borderLeftWidth: 3,
      flexDirection: 'row',
      paddingRight: 16,
      paddingVertical: 2,
    },
    addedRow: {
      backgroundColor: theme.colors.codeDiffAdded,
      borderLeftColor: theme.colors.success,
    },
    removedRow: {
      backgroundColor: theme.colors.codeDiffDeleted,
      borderLeftColor: theme.colors.danger,
    },
    focusedHunkRow: {
      borderLeftColor: theme.colors.accent,
    },
    gutterText: {
      color: theme.colors.inkFaint,
      fontFamily: MONOSPACE_FONT,
      fontSize: 11,
      lineHeight: 18,
      paddingHorizontal: 6,
      textAlign: 'right',
      width: 38,
    },
    signText: {
      color: theme.colors.inkTertiary,
      fontFamily: MONOSPACE_FONT,
      fontSize: 12,
      lineHeight: 18,
      width: 16,
    },
    codeText: {
      color: theme.colors.codeForeground,
      fontFamily: MONOSPACE_FONT,
      fontSize: 12,
      lineHeight: 18,
    },
    codeTextWrapped: { flex: 1 },
    addedText: { color: theme.colors.successText },
    removedText: { color: theme.colors.danger },
    pressed: { opacity: 0.65 },
  })
