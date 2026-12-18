import { copyTableLabel } from '@/components/copy-feedback'
import { tapFeedback } from '@/components/haptics'
import { type Block, tableLayout } from '@/components/markdown-blocks'
import { filterTableRows, formatTableCitation, tableToMarkdown, tableToTsv } from '@/components/markdown-table-logic'
import { NativeIcon } from '@/components/native-icon'
import { SurfaceErrorBoundary } from '@/components/surface-error-boundary'
import { format, t as message } from '@/locale'
import { useComposerDraftStore } from '@/state/composer-drafts'
import { showSnackbar } from '@/state/snackbar'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import { useEffect, useMemo, useState } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

export function NativeTablePreviewSheet({
  block,
  onClose,
  open,
  sessionId,
}: {
  readonly block: Block
  readonly onClose: () => void
  readonly open: boolean
  readonly sessionId?: string | undefined
}): React.JSX.Element | null {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const insets = useSafeAreaInsets()
  const [filterOpen, setFilterOpen] = useState(false)
  const [filterQuery, setFilterQuery] = useState('')

  useEffect(() => {
    if (!open) {
      setFilterOpen(false)
      setFilterQuery('')
    }
  }, [open])

  const header = useMemo(() => block.header ?? [], [block.header])
  const allRows = useMemo(() => block.rows ?? [], [block.rows])
  const visibleRows = useMemo(
    () => (filterOpen ? filterTableRows(allRows, filterQuery) : allRows),
    [allRows, filterOpen, filterQuery],
  )

  if (!open) return null

  const { align, columns } = tableLayout(block)
  const totalRows = visibleRows.length + (header.length > 0 ? 1 : 0)

  const copyTsv = async (): Promise<void> => {
    try {
      const clip = await import('expo-clipboard')
      await clip.setStringAsync(tableToTsv({ header, rows: visibleRows }))
      tapFeedback()
      showSnackbar(copyTableLabel({ rows: totalRows, columns }))
    } catch {
      showSnackbar(message('markdown.copyFailed'))
    }
  }

  const copyMarkdown = async (): Promise<void> => {
    try {
      const clip = await import('expo-clipboard')
      await clip.setStringAsync(tableToMarkdown({ header, rows: visibleRows }))
      tapFeedback()
      showSnackbar(message('markdown.tableCopied'))
    } catch {
      showSnackbar(message('markdown.copyFailed'))
    }
  }

  const citeInChat = (): void => {
    if (!sessionId) return
    const citation = formatTableCitation({ header, rows: visibleRows })
    if (citation === '') return
    const store = useComposerDraftStore.getState()
    const current = store.drafts[sessionId] ?? ''
    const next = current.trim() === '' ? `${citation}\n` : `${current.trimEnd()}\n\n${citation}\n`
    store.setDraft(sessionId, next)
    tapFeedback()
    showSnackbar(message('markdown.tableCitedToast'))
    onClose()
  }

  return (
    <Modal animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet" visible={open}>
      <SurfaceErrorBoundary onDismiss={onClose}>
        <View style={s.root}>
          <View style={s.header}>
            <View style={s.titleWrap}>
              <Text numberOfLines={1} style={s.title}>
                {format('markdown.tableSheetTitle', { rows: totalRows, columns })}
              </Text>
              <Text numberOfLines={1} style={s.subtitle}>
                {message('markdown.tableScrollHint')}
              </Text>
            </View>
            <Pressable
              accessibilityLabel={message('markdown.copyTable')}
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => void copyTsv()}
              style={({ pressed }) => [s.iconBtn, pressed && s.pressed]}
            >
              <NativeIcon color={theme.colors.inkMuted} name="copy-outline" size={18} />
            </Pressable>
            <Pressable
              accessibilityLabel={message('common.close')}
              accessibilityRole="button"
              hitSlop={8}
              onPress={onClose}
              style={({ pressed }) => [s.iconBtn, pressed && s.pressed]}
            >
              <NativeIcon color={theme.colors.ink} name="close-outline" size={20} />
            </Pressable>
          </View>
          <View style={s.toolbar}>
            {allRows.length > 0 ? (
              <Pressable
                accessibilityLabel={message('markdown.tableFilterPlaceholder')}
                accessibilityRole="button"
                accessibilityState={{ selected: filterOpen }}
                hitSlop={6}
                onPress={() => {
                  tapFeedback()
                  setFilterOpen((prev) => !prev)
                }}
                style={({ pressed }) => [s.iconBtn, filterOpen && s.iconBtnActive, pressed && s.pressed]}
              >
                <NativeIcon
                  color={filterOpen ? theme.colors.accent : theme.colors.inkMuted}
                  name="search-outline"
                  size={17}
                />
              </Pressable>
            ) : null}
            <Pressable
              accessibilityLabel={message('markdown.tableCopyMarkdown')}
              accessibilityRole="button"
              hitSlop={6}
              onPress={() => void copyMarkdown()}
              style={({ pressed }) => [s.iconBtn, pressed && s.pressed]}
            >
              <NativeIcon color={theme.colors.inkMuted} name="code-outline" size={17} />
            </Pressable>
            {sessionId ? (
              <Pressable
                accessibilityLabel={message('markdown.tableCiteInChat')}
                accessibilityRole="button"
                hitSlop={6}
                onPress={citeInChat}
                style={({ pressed }) => [s.citeBtn, pressed && s.pressed]}
              >
                <Text style={s.citeText}>{message('markdown.codeSheetCiteInChat')}</Text>
              </Pressable>
            ) : null}
          </View>
          {filterOpen ? (
            <View style={s.filterBar}>
              <NativeIcon color={theme.colors.inkTertiary} name="search-outline" size={15} />
              <TextInput
                accessibilityLabel={message('markdown.tableFilterPlaceholder')}
                autoCapitalize="none"
                autoCorrect={false}
                autoFocus
                onChangeText={setFilterQuery}
                placeholder={message('markdown.tableFilterPlaceholder')}
                placeholderTextColor={theme.colors.inkFaint}
                style={s.filterInput}
                value={filterQuery}
              />
              {filterQuery !== '' ? (
                <Pressable
                  accessibilityLabel={message('common.close')}
                  accessibilityRole="button"
                  hitSlop={6}
                  onPress={() => setFilterQuery('')}
                >
                  <NativeIcon color={theme.colors.inkTertiary} name="close-fill" size={15} />
                </Pressable>
              ) : null}
            </View>
          ) : null}
          <View style={s.stage}>
            {visibleRows.length === 0 && allRows.length > 0 ? (
              <View style={s.emptyWrap}>
                <Text style={s.emptyText}>{message('markdown.tableFilterEmpty')}</Text>
              </View>
            ) : (
              <ScrollView horizontal maximumZoomScale={2.5} minimumZoomScale={1} showsHorizontalScrollIndicator>
                <View style={s.grid}>
                  <View style={[s.row, s.headRow]}>
                    {Array.from({ length: columns }, (_, col) => {
                      const side = align[col]
                      return (
                        <View
                          key={`head-${String(col)}`}
                          style={[
                            s.cell,
                            s.headCell,
                            side === 'center' ? s.alignCenter : side === 'right' ? s.alignRight : s.alignLeft,
                          ]}
                        >
                          <Text selectable style={s.headText}>
                            {header[col] ?? ''}
                          </Text>
                        </View>
                      )
                    })}
                  </View>
                  <ScrollView
                    contentContainerStyle={[s.bodyScroll, { paddingBottom: Math.max(32, insets.bottom + 16) }]}
                    showsVerticalScrollIndicator
                  >
                    {visibleRows.map((row, rowIndex) => (
                      <View key={`row-${String(rowIndex)}`} style={[s.row, rowIndex % 2 === 1 && s.zebraRow]}>
                        {Array.from({ length: columns }, (_, col) => {
                          const side = align[col]
                          return (
                            <View
                              key={`cell-${String(rowIndex)}-${String(col)}`}
                              style={[
                                s.cell,
                                side === 'center' ? s.alignCenter : side === 'right' ? s.alignRight : s.alignLeft,
                              ]}
                            >
                              <Text selectable style={s.cellText}>
                                {row[col] ?? ''}
                              </Text>
                            </View>
                          )
                        })}
                      </View>
                    ))}
                  </ScrollView>
                </View>
              </ScrollView>
            )}
          </View>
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
    titleWrap: { flex: 1, gap: 2, minWidth: 0 },
    title: { color: theme.colors.ink, fontSize: 15, fontWeight: '600', lineHeight: 20 },
    subtitle: { color: theme.colors.inkTertiary, fontSize: 11, lineHeight: 15 },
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
    iconBtnActive: { backgroundColor: theme.colors.accentSoft },
    citeBtn: {
      alignItems: 'center',
      backgroundColor: theme.colors.accentSoft,
      borderRadius: theme.radius.pill,
      height: 34,
      justifyContent: 'center',
      marginLeft: 'auto',
      paddingHorizontal: 12,
    },
    citeText: { color: theme.colors.accentText, fontSize: 12, fontWeight: '600', lineHeight: 16 },
    filterBar: {
      alignItems: 'center',
      backgroundColor: theme.colors.surfaceMuted,
      borderBottomColor: theme.colors.borderHairline,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 7,
    },
    filterInput: { color: theme.colors.ink, flex: 1, fontSize: 13, lineHeight: 18, paddingVertical: 2 },
    stage: { flex: 1 },
    emptyWrap: { alignItems: 'center', flex: 1, justifyContent: 'center', paddingHorizontal: 24 },
    emptyText: { color: theme.colors.inkMuted, fontSize: 13, lineHeight: 20 },
    grid: { flexDirection: 'column', paddingHorizontal: 14, paddingTop: 8 },
    bodyScroll: { paddingBottom: 32 },
    row: { flexDirection: 'row' },
    headRow: {
      backgroundColor: theme.colors.surfaceMuted,
      borderBottomColor: theme.colors.borderStrong,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderRadius: theme.radius.sm,
    },
    zebraRow: { backgroundColor: theme.colors.surfaceMuted },
    cell: {
      borderBottomColor: theme.colors.borderHairline,
      borderBottomWidth: StyleSheet.hairlineWidth,
      justifyContent: 'center',
      paddingHorizontal: 14,
      paddingVertical: 10,
      width: 168,
    },
    headCell: { borderBottomWidth: 0 },
    alignLeft: { alignItems: 'flex-start' },
    alignCenter: { alignItems: 'center' },
    alignRight: { alignItems: 'flex-end' },
    headText: { color: theme.colors.ink, fontSize: 13, fontWeight: '600', lineHeight: 20 },
    cellText: { color: theme.colors.ink, fontSize: 13, lineHeight: 20 },
    pressed: { opacity: 0.6 },
  })
