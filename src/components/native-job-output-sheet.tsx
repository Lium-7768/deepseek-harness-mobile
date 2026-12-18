import { type MobileApi } from '@/api/mobile-api'
import { tapFeedback, warnFeedback } from '@/components/haptics'
import { filterJobLogText, formatJobLogTailCitation, stripAnsiSequences } from '@/components/job-output-logic'
import { jobStatusLabel } from '@/components/native-agent-activity'
import { NativeIcon } from '@/components/native-icon'
import { SurfaceErrorBoundary } from '@/components/surface-error-boundary'
import { format, t as message } from '@/locale'
import { useComposerDraftStore } from '@/state/composer-drafts'
import { showSnackbar } from '@/state/snackbar'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import { MONOSPACE_FONT } from '@/theme/platform'
import type { MobileJobOutputChunk, MobileJobView } from '@/types/mobile'
import { FlashList, type FlashListRef } from '@shopify/flash-list'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

const CHUNK_LINES_PER_CELL = 40

export interface LogCellItem {
  readonly id: string
  readonly text: string
}

/** Splits large terminal output into fixed-line cells so `FlashList` recycles native text views smoothly. */
export function buildJobLogCells(combinedText: string): LogCellItem[] {
  if (combinedText === '') return []
  const lines = combinedText.split('\n')
  const cells: LogCellItem[] = []
  for (let i = 0; i < lines.length; i += CHUNK_LINES_PER_CELL) {
    cells.push({ id: `log-${i}`, text: lines.slice(i, i + CHUNK_LINES_PER_CELL).join('\n') })
  }
  return cells
}

export function NativeJobOutputSheet({
  api,
  job,
  onClose,
  onJobKilled,
  sessionId,
}: {
  api: MobileApi
  job: MobileJobView | undefined
  onClose: () => void
  onJobKilled?: () => void
  sessionId: string
}): React.JSX.Element | null {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const insets = useSafeAreaInsets()
  const [loading, setLoading] = useState(false)
  const [killing, setKilling] = useState(false)
  const [chunks, setChunks] = useState<MobileJobOutputChunk[]>([])
  const [lossy, setLossy] = useState(false)
  const [settled, setSettled] = useState(false)
  const [errorText, setErrorText] = useState<string | undefined>(undefined)
  const [followTail, setFollowTail] = useState(true)
  const [filterOpen, setFilterOpen] = useState(false)
  const [filterQuery, setFilterQuery] = useState('')
  const nextCursorRef = useRef<number | undefined>(undefined)
  const listRef = useRef<FlashListRef<LogCellItem> | null>(null)

  const fetchOutput = useCallback(
    async (incremental: boolean) => {
      if (!job) return
      if (!incremental) setLoading(true)
      try {
        const payload = await api.readJobOutput(sessionId, job.id, incremental ? nextCursorRef.current : undefined)
        nextCursorRef.current = payload.next
        setLossy((prev) => prev || payload.lossy)
        setSettled(payload.settled)
        setErrorText(undefined)
        if (incremental) {
          if (payload.chunks.length > 0) setChunks((prev) => [...prev, ...payload.chunks])
        } else {
          setChunks(payload.chunks)
        }
      } catch (error) {
        if (!incremental) setErrorText(error instanceof Error ? error.message : message('common.retry'))
      } finally {
        if (!incremental) setLoading(false)
      }
    },
    [api, job, sessionId],
  )

  useEffect(() => {
    if (!job) return
    nextCursorRef.current = undefined
    setChunks([])
    setLossy(false)
    setKilling(false)
    setSettled(job.status !== 'running' && job.status !== 'queued')
    setErrorText(undefined)
    setFollowTail(job.status === 'running' || job.status === 'queued')
    setFilterOpen(false)
    setFilterQuery('')
    void fetchOutput(false)
  }, [fetchOutput, job])

  useEffect(() => {
    if (!job || settled) return
    const timer = setInterval(() => {
      void fetchOutput(true)
    }, 2_000)
    return () => clearInterval(timer)
  }, [fetchOutput, job, settled])

  const cleanText = useMemo(() => stripAnsiSequences(chunks.map((chunk) => chunk.text).join('')), [chunks])
  const visibleText = useMemo(
    () => (filterOpen ? filterJobLogText(cleanText, filterQuery) : cleanText),
    [cleanText, filterOpen, filterQuery],
  )
  const logCells = useMemo(() => buildJobLogCells(visibleText), [visibleText])

  useEffect(() => {
    if (!followTail || logCells.length === 0) return
    const timer = setTimeout(() => {
      listRef.current?.scrollToEnd({ animated: true })
    }, 40)
    return () => clearTimeout(timer)
  }, [followTail, logCells.length, visibleText.length])

  const copyLog = (): void => {
    if (!visibleText) return
    void import('expo-clipboard')
      .then((clipboardMod) => clipboardMod.setStringAsync(visibleText))
      .then(() => {
        tapFeedback()
        showSnackbar(message('conversation.copied'))
      })
  }

  const citeTailInChat = (): void => {
    if (!visibleText) return
    const citation = formatJobLogTailCitation(job?.label ?? job?.id ?? '', visibleText, 40)
    if (citation === '') return
    const current = useComposerDraftStore.getState().drafts[sessionId] ?? ''
    const next = current.trim() === '' ? `${citation}\n` : `${current.trimEnd()}\n\n${citation}\n`
    useComposerDraftStore.getState().setDraft(sessionId, next)
    tapFeedback()
    showSnackbar(message('conversation.jobOutputCitedToast'))
    onClose()
  }

  const confirmKillJob = (): void => {
    if (!job || killing) return
    warnFeedback()
    Alert.alert(
      message('conversation.jobKillConfirmTitle'),
      format('conversation.jobKillConfirmBody', { label: job.label || job.id }),
      [
        { style: 'cancel', text: message('common.cancel') },
        {
          style: 'destructive',
          text: message('conversation.jobKillAction'),
          onPress: () => {
            setKilling(true)
            void api
              .killJob(sessionId, job.id)
              .then(() => {
                setSettled(true)
                showSnackbar(message('conversation.jobKilledToast'))
                onJobKilled?.()
                void fetchOutput(true)
              })
              .catch((error: unknown) => {
                Alert.alert(
                  message('conversation.jobKillFailedTitle'),
                  error instanceof Error ? error.message : message('common.retry'),
                )
              })
              .finally(() => setKilling(false))
          },
        },
      ],
    )
  }

  return (
    <Modal animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet" visible={job !== undefined}>
      <SurfaceErrorBoundary onDismiss={onClose} resetKey={job?.id}>
        <View style={s.root}>
          <View style={s.header}>
            <View style={s.headerCopy}>
              <Text numberOfLines={1} style={s.title}>
                {job?.label ?? message('conversation.jobOutputTitle')}
              </Text>
              <Text numberOfLines={1} style={s.subtitle}>
                {job
                  ? `${job.id} · ${jobStatusLabel(settled && job.status === 'running' ? 'completed' : job.status)}`
                  : ''}
              </Text>
            </View>
            <Pressable
              accessibilityLabel={message('conversation.jobOutputRefresh')}
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => void fetchOutput(false)}
              style={({ pressed }) => [s.iconBtn, pressed && s.pressed]}
            >
              <NativeIcon name="refresh-outline" size={18} color={theme.colors.ink} />
            </Pressable>
            {visibleText ? (
              <Pressable
                accessibilityLabel={message('conversation.copyMessage')}
                accessibilityRole="button"
                hitSlop={8}
                onPress={copyLog}
                style={({ pressed }) => [s.iconBtn, pressed && s.pressed]}
              >
                <NativeIcon name="copy-outline" size={18} color={theme.colors.ink} />
              </Pressable>
            ) : null}
            <Pressable
              accessibilityLabel={message('common.close')}
              accessibilityRole="button"
              hitSlop={8}
              onPress={onClose}
              style={({ pressed }) => [s.iconBtn, pressed && s.pressed]}
            >
              <NativeIcon name="close-outline" size={20} color={theme.colors.ink} />
            </Pressable>
          </View>
          {!settled || cleanText ? (
            <View style={s.toolbar}>
              {!settled ? (
                <>
                  <Pressable
                    accessibilityLabel={message('conversation.jobKillAction')}
                    accessibilityRole="button"
                    disabled={killing}
                    onPress={confirmKillJob}
                    style={({ pressed }) => [s.pillBtnDanger, (pressed || killing) && s.pressed]}
                  >
                    <Text style={s.pillTextDanger}>{message('conversation.jobKillAction')}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityLabel={
                      followTail ? message('conversation.jobOutputFollow') : message('conversation.jobOutputPaused')
                    }
                    accessibilityRole="button"
                    accessibilityState={{ selected: followTail }}
                    onPress={() => setFollowTail((v) => !v)}
                    style={({ pressed }) => [s.pillBtn, followTail && s.pillBtnActive, pressed && s.pressed]}
                  >
                    <Text style={[s.pillText, followTail && s.pillTextActive]}>
                      {followTail ? message('conversation.jobOutputFollow') : message('conversation.jobOutputPaused')}
                    </Text>
                  </Pressable>
                </>
              ) : null}
              {cleanText ? (
                <>
                  <Pressable
                    accessibilityLabel={message('conversation.jobOutputFilterToggle')}
                    accessibilityRole="button"
                    accessibilityState={{ selected: filterOpen }}
                    hitSlop={6}
                    onPress={() => setFilterOpen((v) => !v)}
                    style={({ pressed }) => [s.iconBtn, filterOpen && s.pillBtnActive, pressed && s.pressed]}
                  >
                    <NativeIcon
                      color={filterOpen ? theme.colors.ink : theme.colors.inkMuted}
                      name="search-outline"
                      size={17}
                    />
                  </Pressable>
                  <Pressable
                    accessibilityLabel={message('conversation.jobOutputCiteTail')}
                    accessibilityRole="button"
                    onPress={citeTailInChat}
                    style={({ pressed }) => [s.pillBtnAccent, pressed && s.pressed]}
                  >
                    <Text style={s.pillTextAccent}>{message('conversation.jobOutputCiteTail')}</Text>
                  </Pressable>
                </>
              ) : null}
            </View>
          ) : null}
          {filterOpen && cleanText ? (
            <View style={s.filterBar}>
              <NativeIcon color={theme.colors.inkTertiary} name="search-outline" size={15} />
              <TextInput
                accessibilityLabel={message('conversation.jobOutputFilterToggle')}
                autoCapitalize="none"
                autoCorrect={false}
                autoFocus
                onChangeText={setFilterQuery}
                placeholder={message('conversation.jobOutputFilterPlaceholder')}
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
          {lossy ? (
            <View style={s.lossyBanner}>
              <NativeIcon name="warning-outline" size={14} color={theme.colors.warning} />
              <Text style={s.lossyText}>{message('conversation.jobOutputLossy')}</Text>
            </View>
          ) : null}
          {loading && chunks.length === 0 ? (
            <View style={s.center}>
              <ActivityIndicator color={theme.colors.accent} />
            </View>
          ) : errorText ? (
            <View style={s.center}>
              <Text style={s.errorText}>{errorText}</Text>
            </View>
          ) : logCells.length === 0 ? (
            <View style={s.center}>
              <Text style={s.emptyText}>{message('conversation.jobOutputEmpty')}</Text>
            </View>
          ) : (
            <FlashList
              contentContainerStyle={[s.body, { paddingBottom: Math.max(24, insets.bottom + 12) }]}
              data={logCells}
              keyExtractor={(item) => item.id}
              ref={listRef}
              renderItem={({ item }) => (
                <Text selectable style={s.logText}>
                  {item.text}
                </Text>
              )}
            />
          )}
        </View>
      </SurfaceErrorBoundary>
    </Modal>
  )
}

const makeStyles = (theme: AppTheme) =>
  StyleSheet.create({
    root: { backgroundColor: theme.colors.canvas, flex: 1 },
    header: {
      alignItems: 'center',
      borderBottomColor: theme.colors.borderHairline,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      gap: 4,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    headerCopy: { flex: 1, gap: 2, minWidth: 0 },
    title: { color: theme.colors.ink, fontSize: 15, fontWeight: '600', lineHeight: 20 },
    subtitle: { color: theme.colors.inkTertiary, fontSize: 11, lineHeight: 15 },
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
      borderRadius: theme.radius.control,
      height: 36,
      justifyContent: 'center',
      width: 36,
    },
    pillBtn: {
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: theme.radius.pill,
      paddingHorizontal: 9,
      paddingVertical: 5,
    },
    pillBtnActive: { backgroundColor: theme.colors.interactiveActive },
    pillBtnAccent: {
      backgroundColor: theme.colors.accentSoft,
      borderRadius: theme.radius.pill,
      paddingHorizontal: 9,
      paddingVertical: 5,
    },
    pillBtnDanger: {
      backgroundColor: theme.colors.dangerSoft,
      borderRadius: theme.radius.pill,
      paddingHorizontal: 9,
      paddingVertical: 5,
    },
    pillText: { color: theme.colors.inkMuted, fontSize: 11, fontWeight: '500', lineHeight: 15 },
    pillTextActive: { color: theme.colors.ink, fontWeight: '600' },
    pillTextAccent: { color: theme.colors.accentText, fontSize: 11, fontWeight: '600', lineHeight: 15 },
    pillTextDanger: { color: theme.colors.danger, fontSize: 11, fontWeight: '600', lineHeight: 15 },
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
    lossyBanner: {
      alignItems: 'center',
      backgroundColor: theme.colors.surfaceMuted,
      flexDirection: 'row',
      gap: 6,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    lossyText: { color: theme.colors.inkMuted, flex: 1, fontSize: 12, lineHeight: 16 },
    body: { padding: 14 },
    logText: { color: theme.colors.ink, fontFamily: MONOSPACE_FONT, fontSize: 12, lineHeight: 18 },
    center: { alignItems: 'center', flex: 1, justifyContent: 'center', paddingHorizontal: 24 },
    emptyText: { color: theme.colors.inkMuted, fontSize: 13, lineHeight: 20 },
    errorText: { color: theme.colors.danger, fontSize: 13, lineHeight: 20, textAlign: 'center' },
    pressed: { opacity: 0.6 },
  })
