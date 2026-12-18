import { codeTokenColor, highlightCode, splitHighlightedLines, type CodeToken } from '@/components/code-highlighting'
import { tapFeedback } from '@/components/haptics'
import { NativeIcon } from '@/components/native-icon'
import { SurfaceErrorBoundary } from '@/components/surface-error-boundary'
import { t as message } from '@/locale'
import { useComposerDraftStore } from '@/state/composer-drafts'
import { wrapTextAsCodeBlock } from '@/state/quick-prompts'
import { showSnackbar } from '@/state/snackbar'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import { MONOSPACE_FONT } from '@/theme/platform'
import { useMemo, useState } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

export interface CodePreviewTarget {
  readonly code: string
  readonly language?: string | undefined
}

/**
 * Full-screen code fence review modal with line numbers, wrap toggle, copy, and one-tap draft citation.
 */
export function NativeCodePreviewSheet({
  onClose,
  sessionId,
  target,
}: {
  readonly onClose: () => void
  readonly sessionId?: string | undefined
  readonly target: CodePreviewTarget | undefined
}): React.JSX.Element | null {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const insets = useSafeAreaInsets()
  const [showLineNumbers, setShowLineNumbers] = useState(true)
  const [wrapped, setWrapped] = useState(false)

  const lines = useMemo<CodeToken[][]>(() => {
    if (!target) return []
    return splitHighlightedLines(highlightCode(target.code, target.language))
  }, [target])

  if (!target) return null

  const tokenStyle = (kind: CodeToken['kind']) => {
    switch (kind) {
      case 'keyword':
        return s.tokenKeyword
      case 'string':
        return s.tokenString
      case 'comment':
        return s.tokenComment
      case 'constant':
        return s.tokenConstant
      case 'function':
        return s.tokenFunction
      case 'parameter':
        return s.tokenParameter
      default:
        return s.tokenPlain
    }
  }

  const copyCode = async (): Promise<void> => {
    try {
      const clip = await import('expo-clipboard')
      await clip.setStringAsync(target.code)
      tapFeedback()
      showSnackbar(message('markdown.copied'))
    } catch {
      showSnackbar(message('markdown.copyFailedTitle'))
    }
  }

  const citeInChat = (): void => {
    if (!sessionId) return
    const fenced = wrapTextAsCodeBlock(target.code)
    if (fenced === '') return
    const current = useComposerDraftStore.getState().drafts[sessionId] ?? ''
    const next = current.trim() === '' ? `${fenced}\n` : `${current.trimEnd()}\n\n${fenced}\n`
    useComposerDraftStore.getState().setDraft(sessionId, next)
    tapFeedback()
    showSnackbar(message('markdown.codeSheetCitedToast'))
    onClose()
  }

  const codeBody = (
    <View style={s.codeCard}>
      {lines.map((lineTokens, idx) => (
        <View key={`cl-${String(idx + 1)}`} style={s.codeLine}>
          {showLineNumbers ? (
            <Text selectable={false} style={s.gutterText}>
              {String(idx + 1)}
            </Text>
          ) : null}
          <Text selectable style={s.codeText}>
            {lineTokens.length === 0
              ? ' '
              : lineTokens.map((tok, tokIdx) => (
                  <Text key={`t-${String(tokIdx)}`} style={tokenStyle(tok.kind)}>
                    {tok.text}
                  </Text>
                ))}
          </Text>
        </View>
      ))}
    </View>
  )

  return (
    <Modal animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet" visible>
      <SurfaceErrorBoundary onDismiss={onClose} resetKey={target.code.slice(0, 64)}>
        <View style={s.root}>
          <View style={s.header}>
            <View style={s.headerTitleWrap}>
              <Text numberOfLines={1} style={s.title}>
                {target.language || message('markdown.code')}
              </Text>
              <Text style={s.subtitle}>{`${String(lines.length)} L`}</Text>
            </View>
            <Pressable
              accessibilityLabel={message('markdown.copyCode')}
              accessibilityRole="button"
              hitSlop={6}
              onPress={() => void copyCode()}
              style={({ pressed }) => [s.iconBtn, pressed && s.pressed]}
            >
              <NativeIcon color={theme.colors.inkMuted} name="copy-outline" size={18} />
            </Pressable>
            <Pressable
              accessibilityLabel={message('common.close')}
              accessibilityRole="button"
              hitSlop={6}
              onPress={onClose}
              style={({ pressed }) => [s.iconBtn, pressed && s.pressed]}
            >
              <NativeIcon color={theme.colors.ink} name="close-outline" size={20} />
            </Pressable>
          </View>
          <View style={s.toolbar}>
            <Pressable
              accessibilityLabel={message('markdown.codeSheetLineNumbers')}
              accessibilityRole="button"
              accessibilityState={{ selected: showLineNumbers }}
              onPress={() => setShowLineNumbers((v) => !v)}
              style={({ pressed }) => [s.pillBtn, showLineNumbers && s.pillBtnActive, pressed && s.pressed]}
            >
              <Text style={[s.pillText, showLineNumbers && s.pillTextActive]}>#</Text>
            </Pressable>
            <Pressable
              accessibilityLabel={wrapped ? message('markdown.unwrapCode') : message('markdown.wrapCode')}
              accessibilityRole="button"
              accessibilityState={{ selected: wrapped }}
              onPress={() => setWrapped((v) => !v)}
              style={({ pressed }) => [s.iconBtn, wrapped && s.pillBtnActive, pressed && s.pressed]}
            >
              <NativeIcon
                color={wrapped ? theme.colors.ink : theme.colors.inkMuted}
                name={wrapped ? 'nowrap-fill' : 'wrap-fill'}
                size={16}
              />
            </Pressable>
            {sessionId !== undefined ? (
              <Pressable
                accessibilityLabel={message('markdown.codeSheetCiteInChat')}
                accessibilityRole="button"
                onPress={citeInChat}
                style={({ pressed }) => [s.pillBtnAccent, pressed && s.pressed]}
              >
                <Text style={s.pillTextAccent}>{message('markdown.codeSheetCiteInChat')}</Text>
              </Pressable>
            ) : null}
          </View>
          <ScrollView contentContainerStyle={[s.body, { paddingBottom: Math.max(24, insets.bottom + 12) }]}>
            {wrapped ? (
              codeBody
            ) : (
              <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator>
                {codeBody}
              </ScrollView>
            )}
          </ScrollView>
        </View>
      </SurfaceErrorBoundary>
    </Modal>
  )
}

const makeStyles = (theme: AppTheme) =>
  StyleSheet.create({
    root: { backgroundColor: theme.colors.surface, flex: 1 },
    header: {
      alignItems: 'center',
      borderBottomColor: theme.colors.border,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      gap: 6,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    headerTitleWrap: { flex: 1, gap: 2 },
    title: { color: theme.colors.ink, fontSize: 15, fontWeight: '600', lineHeight: 20 },
    subtitle: { color: theme.colors.inkTertiary, fontSize: 11, fontVariant: ['tabular-nums'], lineHeight: 15 },
    toolbar: {
      alignItems: 'center',
      borderBottomColor: theme.colors.borderHairline,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    iconBtn: {
      alignItems: 'center',
      borderRadius: theme.radius.control,
      height: 36,
      justifyContent: 'center',
      width: 36,
    },
    pillBtn: {
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: theme.radius.pill,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    pillBtnActive: { backgroundColor: theme.colors.interactiveActive },
    pillBtnAccent: {
      backgroundColor: theme.colors.accentSoft,
      borderRadius: theme.radius.pill,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    pillText: { color: theme.colors.inkMuted, fontSize: 12, fontWeight: '500', lineHeight: 16 },
    pillTextActive: { color: theme.colors.ink, fontWeight: '600' },
    pillTextAccent: { color: theme.colors.accentText, fontSize: 12, fontWeight: '600', lineHeight: 16 },
    body: { padding: 12 },
    codeCard: {
      backgroundColor: theme.colors.codeBackground,
      borderRadius: theme.radius.md,
      minWidth: 320,
      paddingVertical: 8,
    },
    codeLine: {
      alignItems: 'flex-start',
      flexDirection: 'row',
      minHeight: 20,
      paddingHorizontal: 10,
    },
    gutterText: {
      color: theme.colors.inkFaint,
      fontFamily: MONOSPACE_FONT,
      fontSize: 11,
      fontVariant: ['tabular-nums'],
      lineHeight: 20,
      marginRight: 10,
      minWidth: 30,
      textAlign: 'right',
    },
    codeText: {
      color: theme.colors.codeForeground,
      flex: 1,
      fontFamily: MONOSPACE_FONT,
      fontSize: 12,
      lineHeight: 20,
    },
    tokenPlain: { color: codeTokenColor(theme) },
    tokenKeyword: { color: codeTokenColor(theme, 'keyword') },
    tokenString: { color: codeTokenColor(theme, 'string') },
    tokenComment: { color: codeTokenColor(theme, 'comment') },
    tokenConstant: { color: codeTokenColor(theme, 'constant') },
    tokenFunction: { color: codeTokenColor(theme, 'function') },
    tokenParameter: { color: codeTokenColor(theme, 'parameter') },
    pressed: { opacity: 0.65 },
  })
