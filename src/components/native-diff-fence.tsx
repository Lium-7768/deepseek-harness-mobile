import { NativeIcon } from '@/components/native-icon'
import {
  diffFenceStat,
  diffFenceToToolFileChange,
  parseDiffFence,
  type DiffFenceRow,
} from '@/components/markdown-diff-fence'
import { NativeDiffPreviewSheet } from '@/components/native-diff-preview-sheet'
import { format, t as message } from '@/locale'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import { MONOSPACE_FONT } from '@/theme/platform'
import { useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'

/** Rows drawn on initial mount so large diffs stay 60/120fps during conversation scroll. */
const COLLAPSED_DIFF_ROWS = 80
/** Hard ceiling even after expansion so huge generated patches never exhaust native text views. */
const MAX_RENDERED_ROWS = 400

export function NativeDiffFence({
  copied,
  copiedSize,
  failed,
  draftScope,
  onCopy,
  spacing,
  text,
}: {
  copied: boolean
  copiedSize?: string
  draftScope?: string
  failed: boolean
  onCopy: () => void
  spacing: number
  text: string
}): React.JSX.Element {
  const theme = useAppTheme()
  const styles = useThemedStyles(makeStyles)
  const [expanded, setExpanded] = useState(false)
  const [fullscreenOpen, setFullscreenOpen] = useState(false)
  const rows = useMemo(() => parseDiffFence(text), [text])
  const stat = useMemo(() => diffFenceStat(rows), [rows])
  const cappedTotal = Math.min(rows.length, MAX_RENDERED_ROWS)
  const canCollapse = cappedTotal > COLLAPSED_DIFF_ROWS
  const visibleLimit = !canCollapse || expanded ? cappedTotal : COLLAPSED_DIFF_ROWS
  const shown = useMemo(() => rows.slice(0, visibleLimit), [rows, visibleLimit])
  const spacingStyle = useMemo(() => StyleSheet.create({ top: { marginTop: spacing } }), [spacing])
  const fullscreenChange = useMemo(
    () => (fullscreenOpen ? diffFenceToToolFileChange(text) : undefined),
    [fullscreenOpen, text],
  )

  return (
    <View style={[styles.card, spacingStyle.top]}>
      <View style={styles.header}>
        <Text style={styles.language}>{message('markdown.diff')}</Text>
        <Text style={styles.stat}>{format('tool.diffStat', { added: stat.added, removed: stat.removed })}</Text>
        {copiedSize === undefined ? null : (
          <Text ellipsizeMode="tail" numberOfLines={1} style={styles.copySize}>
            {copiedSize}
          </Text>
        )}
        <View style={styles.headerSpacer} />
        {rows.length >= 6 ? (
          <Pressable
            android_ripple={{ borderless: false }}
            accessibilityRole="button"
            accessibilityLabel={message('markdown.expandDiffFullscreen')}
            hitSlop={8}
            onPress={() => setFullscreenOpen(true)}
            style={styles.actionButton}
          >
            <NativeIcon name="chevrons-up-down-outline" size={14} color={theme.colors.inkMuted} />
          </Pressable>
        ) : null}
        <Pressable
          android_ripple={{ borderless: false }}
          accessibilityRole="button"
          accessibilityLabel={
            copied
              ? (copiedSize ?? message('markdown.copied'))
              : failed
                ? message('markdown.copyFailedTitle')
                : message('markdown.copyCode')
          }
          hitSlop={8}
          onPress={onCopy}
          style={styles.actionButton}
        >
          <NativeIcon
            name={copied ? 'check-outline' : 'copy-outline'}
            size={16}
            color={copied ? theme.colors.codeSuccess : failed ? theme.colors.danger : theme.colors.inkMuted}
          />
        </Pressable>
      </View>
      <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator contentContainerStyle={styles.body}>
        <View>
          {shown.map((row, index) => (
            <DiffRowView key={index} row={row} styles={styles} />
          ))}
        </View>
      </ScrollView>
      {canCollapse ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            expanded ? message('markdown.collapse') : format('markdown.expandAll', { count: cappedTotal })
          }
          onPress={() => setExpanded((prev) => !prev)}
          style={({ pressed }) => [styles.toggleBtn, pressed && styles.pressed]}
        >
          <Text style={styles.toggleText}>
            {expanded ? message('markdown.collapse') : format('markdown.expandAll', { count: cappedTotal })}
          </Text>
        </Pressable>
      ) : null}
      {(!canCollapse || expanded) && rows.length > shown.length ? (
        <Text style={styles.more}>{format('markdown.diffTruncated', { shown: shown.length })}</Text>
      ) : null}
      {fullscreenChange ? (
        <NativeDiffPreviewSheet
          change={fullscreenChange}
          draftScope={draftScope}
          onClose={() => setFullscreenOpen(false)}
          open={fullscreenOpen}
        />
      ) : null}
    </View>
  )
}

function DiffRowView({ row, styles }: { row: DiffFenceRow; styles: DiffFenceStyles }): React.JSX.Element {
  const rowStyle = row.kind === 'add' ? styles.addedRow : row.kind === 'del' ? styles.removedRow : undefined
  const textStyle =
    row.kind === 'add'
      ? styles.addedText
      : row.kind === 'del'
        ? styles.removedText
        : row.kind === 'hunk'
          ? styles.hunkText
          : undefined
  return (
    <View style={rowStyle === undefined ? styles.row : [styles.row, rowStyle]}>
      <Text selectable style={textStyle === undefined ? styles.text : [styles.text, textStyle]}>
        {row.raw === '' ? ' ' : row.raw}
      </Text>
    </View>
  )
}

type DiffFenceStyles = ReturnType<typeof makeStyles>

const makeStyles = (theme: AppTheme) =>
  StyleSheet.create({
    card: { backgroundColor: theme.colors.codeBackground, borderRadius: theme.radius.lg, overflow: 'hidden' },
    header: {
      alignItems: 'center',
      backgroundColor: theme.colors.codeBanner,
      flexDirection: 'row',
      gap: 8,
      paddingBottom: 8,
      paddingHorizontal: 18,
      paddingLeft: 22,
      paddingTop: 10,
    },
    language: {
      color: theme.colors.inkTertiary,
      fontFamily: MONOSPACE_FONT,
      fontSize: 11,
      fontWeight: '400',
      lineHeight: 18,
    },
    stat: { color: theme.colors.inkTertiary, fontFamily: MONOSPACE_FONT, fontSize: 11, lineHeight: 18 },
    headerSpacer: { flex: 1 },
    actionButton: { alignItems: 'center', height: 24, justifyContent: 'center', width: 24 },
    copySize: { color: theme.colors.inkMuted, flexShrink: 1, fontSize: 11, lineHeight: 24 },
    body: { paddingBottom: 16, paddingHorizontal: 16, paddingTop: 8 },
    row: { borderLeftColor: 'transparent', borderLeftWidth: 3, paddingHorizontal: 6, paddingVertical: 1 },
    addedRow: { backgroundColor: theme.colors.codeDiffAdded, borderLeftColor: theme.colors.success },
    removedRow: { backgroundColor: theme.colors.codeDiffDeleted, borderLeftColor: theme.colors.danger },
    text: {
      color: theme.colors.codeForeground,
      flexShrink: 0,
      fontFamily: MONOSPACE_FONT,
      fontSize: 12,
      lineHeight: 19,
      minWidth: 0,
    },
    addedText: { color: theme.colors.success },
    removedText: { color: theme.colors.danger },
    hunkText: { color: theme.colors.inkTertiary },
    toggleBtn: {
      alignItems: 'center',
      backgroundColor: theme.colors.codeBanner,
      borderTopColor: theme.colors.borderHairline,
      borderTopWidth: StyleSheet.hairlineWidth,
      paddingHorizontal: 18,
      paddingVertical: 9,
    },
    toggleText: { color: theme.colors.accent, fontSize: 12, fontWeight: '600', lineHeight: 18 },
    pressed: { opacity: 0.65 },
    more: {
      color: theme.colors.inkTertiary,
      fontFamily: MONOSPACE_FONT,
      fontSize: 11,
      lineHeight: 19,
      paddingBottom: 8,
      paddingHorizontal: 22,
    },
  })
