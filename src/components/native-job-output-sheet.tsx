import { MobileApi } from '@/api/mobile-api'
import { tapFeedback } from '@/components/haptics'
import { jobStatusLabel } from '@/components/native-agent-activity'
import { NativeIcon } from '@/components/native-icon'
import { t as message } from '@/locale'
import { showSnackbar } from '@/state/snackbar'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import type { MobileJobOutputChunk, MobileJobView } from '@/types/mobile'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'

export function NativeJobOutputSheet({
  api,
  job,
  onClose,
  sessionId,
}: {
  api: MobileApi
  job: MobileJobView | undefined
  onClose: () => void
  sessionId: string
}): React.JSX.Element | null {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const [loading, setLoading] = useState(false)
  const [chunks, setChunks] = useState<MobileJobOutputChunk[]>([])
  const [lossy, setLossy] = useState(false)
  const [settled, setSettled] = useState(false)
  const [errorText, setErrorText] = useState<string | undefined>(undefined)
  const nextCursorRef = useRef<number | undefined>(undefined)

  const fetchOutput = useCallback(
    async (incremental: boolean) => {
      if (!job) return
      if (!incremental) setLoading(true)
      try {
        const payload = await api.readJobOutput(
          sessionId,
          job.id,
          incremental ? nextCursorRef.current : undefined,
        )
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
    setSettled(job.status !== 'running' && job.status !== 'queued')
    setErrorText(undefined)
    void fetchOutput(false)
  }, [fetchOutput, job])

  useEffect(() => {
    if (!job || settled) return
    const timer = setInterval(() => {
      void fetchOutput(true)
    }, 2_000)
    return () => clearInterval(timer)
  }, [fetchOutput, job, settled])

  const combinedText = chunks.map((chunk) => chunk.text).join('')

  const copyLog = (): void => {
    if (!combinedText) return
    void import('expo-clipboard').then((clipboardMod) => clipboardMod.setStringAsync(combinedText)).then(() => {
      tapFeedback()
      showSnackbar(message('conversation.copied'))
    })
  }

  return (
    <Modal
      animationType="slide"
      onRequestClose={onClose}
      presentationStyle="pageSheet"
      visible={job !== undefined}
    >
      <View style={s.root}>
        <View style={s.header}>
          <View style={s.headerCopy}>
            <Text numberOfLines={1} style={s.title}>
              {job?.label ?? message('conversation.jobOutputTitle')}
            </Text>
            <Text numberOfLines={1} style={s.subtitle}>
              {job ? `${job.id} · ${jobStatusLabel(settled && job.status === "running" ? "completed" : job.status)}` : ""}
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
          {combinedText ? (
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
        {lossy ? (
          <View style={s.lossyBanner}>
            <NativeIcon name="warning-outline" size={14} color={theme.colors.warningText} />
            <Text style={s.lossyText}>{message('conversation.jobOutputLossy')}</Text>
          </View>
        ) : null}
        {loading && chunks.length === 0 ? (
          <View style={s.center}>
            <ActivityIndicator color={theme.colors.accent} />
          </View>
        ) : errorText !== undefined ? (
          <View style={s.center}>
            <Text style={s.errorText}>{errorText}</Text>
          </View>
        ) : combinedText === "" ? (
          <View style={s.center}>
            <Text style={s.emptyText}>{message('conversation.jobOutputEmpty')}</Text>
          </View>
        ) : (
          <ScrollView contentContainerStyle={s.body}>
            <Text selectable style={s.logText}>
              {combinedText}
            </Text>
          </ScrollView>
        )}
      </View>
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
    iconBtn: { alignItems: "center", height: 36, justifyContent: "center", width: 36 },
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
    logText: { color: theme.colors.ink, fontFamily: 'Menlo', fontSize: 12, lineHeight: 18 },
    center: { alignItems: "center", flex: 1, justifyContent: "center", paddingHorizontal: 24 },
    emptyText: { color: theme.colors.inkMuted, fontSize: 13, lineHeight: 20 },
    errorText: { color: theme.colors.danger, fontSize: 13, lineHeight: 20, textAlign: "center" },
    pressed: { opacity: 0.6 },
  })
