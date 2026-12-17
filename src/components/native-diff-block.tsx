import { tapFeedback } from '@/components/haptics'
import { NativeDiffPreviewSheet } from '@/components/native-diff-preview-sheet'
import { NativeIcon } from '@/components/native-icon'
import { numberDiffLines, type ToolFileChange } from '@/components/tool-diff-logic'
import { format, t as message } from '@/locale'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import { MONOSPACE_FONT } from '@/theme/platform'
import { FIXED_GEOMETRY_FONT_CAP } from '@/theme/text-scale'
import { useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'

/** Lines drawn before the change is cut off; tapping expand opens the full diff sheet. */
const MAX_RENDERED_LINES = 160

export function NativeDiffBlock({
  change,
  draftScope,
  onOpenFile,
}: {
  change: ToolFileChange
  draftScope?: string
  onOpenFile?: (path: string) => void
}): React.JSX.Element {
  const theme = useAppTheme()
  const styles = useThemedStyles(makeStyles)
  const [sheetOpen, setSheetOpen] = useState(false)
  const numbered = useMemo(() => numberDiffLines(change.lines), [change.lines])
  const shown = numbered.slice(0, MAX_RENDERED_LINES)
  const truncated = numbered.length > shown.length

  return (
    <View style={styles.root}>
      <View style={styles.head}>
        {onOpenFile ? (
          <Pressable
            accessibilityLabel={`${message('tool.openFilePreview')} ${change.path}`}
            accessibilityRole="button"
            hitSlop={6}
            onPress={() => {
              tapFeedback()
              onOpenFile(change.path)
            }}
            style={({ pressed }) => [styles.pathButton, pressed && styles.pressed]}
          >
            <Text
              maxFontSizeMultiplier={FIXED_GEOMETRY_FONT_CAP}
              numberOfLines={1}
              style={[styles.path, styles.pathInteractive]}
            >
              {change.path}
            </Text>
          </Pressable>
        ) : (
          <Text maxFontSizeMultiplier={FIXED_GEOMETRY_FONT_CAP} numberOfLines={1} selectable style={styles.path}>
            {change.path}
          </Text>
        )}
        <Text style={styles.stat}>{format('tool.diffStat', { added: change.added, removed: change.removed })}</Text>
        <Pressable
          accessibilityLabel={message('tool.diffExpand')}
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => {
            tapFeedback()
            setSheetOpen(true)
          }}
          style={({ pressed }) => [styles.expandBtn, pressed && styles.pressed]}
        >
          <NativeIcon name="chevrons-up-down-outline" size={13} color={theme.colors.inkTertiary} />
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator style={styles.scrollWrap}>
        <View style={styles.body}>
          {shown.map((line, index) => {
            const isAdded = line.kind === 'added'
            const isRemoved = line.kind === 'removed'
            const gutterNum = String(line.newLine ?? line.oldLine ?? index + 1)
            return (
              <View
                key={index}
                style={[styles.line, isAdded ? styles.addedLine : isRemoved ? styles.removedLine : null]}
              >
                <Text maxFontSizeMultiplier={FIXED_GEOMETRY_FONT_CAP} style={styles.gutter}>
                  {gutterNum}
                </Text>
                <Text
                  selectable
                  style={[styles.text, isAdded ? styles.addedText : isRemoved ? styles.removedText : null]}
                >
                  {(isAdded ? '+ ' : isRemoved ? '- ' : '  ') + line.text}
                </Text>
              </View>
            )
          })}
        </View>
      </ScrollView>
      {truncated ? (
        <Pressable
          accessibilityLabel={message('tool.diffExpand')}
          accessibilityRole="button"
          onPress={() => setSheetOpen(true)}
          style={({ pressed }) => [styles.moreButton, pressed && styles.pressed]}
        >
          <Text style={styles.more}>{format('tool.diffTruncated', { shown: shown.length })}</Text>
          <Text style={styles.moreAction}>{message('tool.diffExpand')}</Text>
        </Pressable>
      ) : null}
      {sheetOpen ? (
        <NativeDiffPreviewSheet
          change={change}
          {...(draftScope === undefined ? {} : { draftScope })}
          onClose={() => setSheetOpen(false)}
          {...(onOpenFile === undefined ? {} : { onOpenFile })}
          open={sheetOpen}
        />
      ) : null}
    </View>
  )
}

const makeStyles = (theme: AppTheme) =>
  StyleSheet.create({
    root: { gap: 4 },
    head: { alignItems: 'center', flexDirection: 'row', gap: 6 },
    pathButton: { flex: 1, minWidth: 0 },
    path: {
      color: theme.colors.inkMuted,
      flex: 1,
      fontFamily: MONOSPACE_FONT,
      fontSize: 11,
      fontWeight: '500',
      lineHeight: 16,
    },
    pathInteractive: { color: theme.colors.accentText },
    stat: { color: theme.colors.inkTertiary, fontFamily: MONOSPACE_FONT, fontSize: 11, lineHeight: 16 },
    expandBtn: {
      alignItems: 'center',
      borderRadius: theme.radius.xs,
      height: 24,
      justifyContent: 'center',
      width: 24,
    },
    scrollWrap: {
      backgroundColor: theme.colors.codeBackground,
      borderColor: theme.colors.borderHairline,
      borderRadius: theme.radius.sm,
      borderWidth: StyleSheet.hairlineWidth,
    },
    body: { minWidth: '100%', paddingVertical: 4 },
    line: {
      alignItems: 'flex-start',
      borderLeftColor: 'transparent',
      borderLeftWidth: 3,
      flexDirection: 'row',
      paddingRight: 18,
      paddingVertical: 1,
    },
    addedLine: {
      backgroundColor: theme.colors.codeDiffAdded,
      borderLeftColor: theme.colors.success,
    },
    removedLine: {
      backgroundColor: theme.colors.codeDiffDeleted,
      borderLeftColor: theme.colors.danger,
    },
    gutter: {
      color: theme.colors.inkFaint,
      fontFamily: MONOSPACE_FONT,
      fontSize: 10,
      lineHeight: 18,
      paddingHorizontal: 6,
      textAlign: 'right',
      width: 34,
    },
    text: {
      color: theme.colors.codeForeground,
      fontFamily: MONOSPACE_FONT,
      fontSize: 11,
      lineHeight: 18,
    },
    addedText: { color: theme.colors.successText },
    removedText: { color: theme.colors.danger },
    moreButton: { alignItems: 'center', flexDirection: 'row', gap: 8, paddingHorizontal: 4, paddingTop: 4 },
    more: { color: theme.colors.inkTertiary, fontSize: 11, lineHeight: 16 },
    moreAction: { color: theme.colors.accentText, fontSize: 11, fontWeight: '600', lineHeight: 16 },
    pressed: { opacity: 0.65 },
  })
