import { extractLatestSubagentAnswer } from './subagent-logic'
import { MobileApi } from '@/api/mobile-api'
import { queryKeys } from '@/api/query-keys'
import { ConversationDisclosureContext, useConversationDisclosuresState } from '@/components/conversation-disclosure'
import { conversationRowKey } from '@/components/conversation-flow'
import { tapFeedback } from '@/components/haptics'
import { appendWorkspaceReferenceToDraft, parseWorkspaceInlineCodePath } from '@/components/markdown-inline-path'
import { formatQuoteText } from '@/components/markdown-quote'
import { NativeTurnStatus } from '@/components/native-conversation-status'
import { NativeDeliverablePreviewSheet, type PreviewFileTarget } from '@/components/native-deliverable-preview-sheet'
import { NativeDeliverablesRow } from '@/components/native-deliverables-row'
import { NativeEmptyState } from '@/components/native-empty-state'
import { NativeIcon } from '@/components/native-icon'
import { NativeKeyboardAvoidingView } from '@/components/native-keyboard-avoiding-view'
import { NativeProcessGroup } from '@/components/native-process-group'
import { NativeSessionFindBar } from '@/components/native-session-find-bar'
import { NativeSessionOutlineSheet } from '@/components/native-session-outline-sheet'
import { NativeTurnGroup } from '@/components/native-turn-group'
import { NativeTurnTriggerRow } from '@/components/native-turn-trigger-row'
import { firstParam, withErrorContext } from '@/components/route-params'
import { backToSession } from '@/components/session-back'
import type { NativeConversationRow } from '@/components/session-conversation-logic'
import { MessageRow } from '@/components/session-message-row'
import type { NativeProcessRow } from '@/components/session-process-logic'
import { SessionLoadingStage, SessionSyncingPill } from '@/components/native-session-loading'
import { ErrorNotice } from '@/components/session-screen-state'
import type { NativeTurnMemberRow } from '@/components/session-turn-logic'
import { SurfaceErrorBoundary } from '@/components/surface-error-boundary'
import { WorkspaceComposer } from '@/components/workspace-composer'
import { WorkspaceShell } from '@/components/workspace-shell'
import { workspaceKeyboardVerticalOffset } from '@/components/workspace-shell-logic'
import {
  CONVERSATION_GAP_STYLES,
  useConversationTranscript,
  type TranscriptListEntry,
} from '@/hooks/use-conversation-transcript'
import { useScreenActive } from '@/hooks/use-screen-active'
import { useStreamingKeepAwake } from '@/hooks/use-streaming-keep-awake'
import { format, t as message } from '@/locale'
import { useComposerDraftStore } from '@/state/composer-drafts'
import { useConnectionStore } from '@/state/connection'
import { useMobileSyncStore } from '@/state/mobile-sync'
import { useSessionSelectionStore } from '@/state/session-selection'
import { showSnackbar } from '@/state/snackbar'
import { mergeEventItems } from '@/sync/event-items'
import { sessionWindow } from '@/sync/session-window'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import type { SessionEventsPayload, SessionListPayload } from '@/types/mobile'
import { FlashList, type FlashListRef } from '@shopify/flash-list'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

/** Renders one desktop-owned direct child without treating the child as an ordinary root session. */
export default function SubagentSessionScreen(): React.JSX.Element {
  const theme = useAppTheme()
  const styles = useThemedStyles(makeStyles)
  const { sessionId, parentSessionId, mode } = useLocalSearchParams<{
    sessionId?: string | string[]
    parentSessionId?: string | string[]
    mode?: string | string[]
  }>()
  const childId = firstParam(sessionId)
  const parentId = firstParam(parentSessionId)
  const childMode =
    firstParam(mode) === 'continuable' ? 'continuable' : firstParam(mode) === 'one-shot' ? 'one-shot' : undefined
  const connection = useConnectionStore((state) => state.connection)
  const streamStatus = useMobileSyncStore((state) => state.status)
  const setActiveSubagent = useSessionSelectionStore((state) => state.setActiveSubagent)
  const client = useMemo(() => (connection ? new MobileApi(connection) : undefined), [connection])
  const queryClient = useQueryClient()
  const active = useScreenActive()
  const insets = useSafeAreaInsets()
  const ready = client !== undefined && childId !== undefined && parentId !== undefined && childMode !== undefined
  const oneShotDoneRef = useRef(false)
  const listRef = useRef<FlashListRef<TranscriptListEntry> | null>(null)
  const [findBarOpen, setFindBarOpen] = useState(false)
  const [outlineOpen, setOutlineOpen] = useState(false)
  const [highlightedKey, setHighlightedKey] = useState<string | undefined>(undefined)
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [previewTargetFile, setPreviewTargetFile] = useState<PreviewFileTarget | undefined>(undefined)

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== undefined) clearTimeout(highlightTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!active || !parentId || !childId || !childMode) {
      setActiveSubagent(undefined)
      return
    }
    setActiveSubagent({ parentSessionId: parentId, childSessionId: childId, mode: childMode })
    return () => {
      setActiveSubagent(undefined)
    }
  }, [active, childId, childMode, parentId, setActiveSubagent])

  const history = useQuery({
    queryKey: queryKeys.subagentHistory(parentId, childId, childMode),
    enabled: ready && active,
    refetchInterval: () => (active && streamStatus !== 'connected' && !oneShotDoneRef.current ? 4_000 : false),
    refetchIntervalInBackground: false,
    queryFn: ({ signal }) => {
      if (!client || !parentId || !childId || !childMode) throw new Error(message('subagent.invalidAddress'))
      return client.withSignal(signal).subagentHistory(parentId, childId, childMode)
    },
  })
  const events = useQuery<SessionEventsPayload>({
    queryKey: queryKeys.sessionEvents(childId),
    enabled: ready && active,
    staleTime: Number.POSITIVE_INFINITY,
    queryFn: () =>
      queryClient.getQueryData<SessionEventsPayload>(queryKeys.sessionEvents(childId)) ?? {
        since: 0,
        items: [],
        status: 'idle',
      },
  })
  useEffect(() => {
    if (active)
      void queryClient.invalidateQueries({ queryKey: queryKeys.subagentHistory(parentId, childId, childMode) })
  }, [active, parentId, childId, childMode, queryClient])
  const catalog = useQuery({
    queryKey: queryKeys.sessionSubagents(parentId),
    enabled: ready && active,
    queryFn: ({ signal }) => {
      if (!client || !parentId) throw new Error(message('subagent.invalidAddress'))
      return client.withSignal(signal).subagents(parentId)
    },
  })
  const parentTitle = useMemo(() => {
    if (!parentId) return undefined
    const cachedList = queryClient.getQueryData<SessionListPayload>(
      queryKeys.sessionList(connection?.gatewayUrl, connection?.deviceId),
    )
    return cachedList?.items.find((item) => item.sessionId === parentId)?.title
  }, [connection?.deviceId, connection?.gatewayUrl, parentId, queryClient])
  const childEntry = catalog.data?.entries.find((entry) => entry.id === childId)
  const childLabel = childEntry?.kind === 'child' ? childEntry.label : undefined
  const send = useMutation({
    mutationFn: async (content: Parameters<MobileApi['sendSubagentMessage']>[2]) => {
      if (!client || !parentId || !childId) throw new Error(message('subagent.invalidAddress'))
      return client.sendSubagentMessage(parentId, childId, content)
    },
    onSuccess: () =>
      void queryClient.invalidateQueries({ queryKey: queryKeys.subagentHistory(parentId, childId, childMode) }),
    onError: (error) =>
      Alert.alert(message('subagent.sendFailedTitle'), withErrorContext(message('subagent.sendFailedBody'), error)),
  })
  const interrupt = useMutation({
    mutationFn: async () => {
      if (!client || !parentId || !childId) throw new Error(message('subagent.invalidAddress'))
      return client.interruptSubagent(parentId, childId)
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: queryKeys.sessionSubagents(parentId) }),
    onError: (error) =>
      Alert.alert(message('subagent.stopFailedTitle'), withErrorContext(message('subagent.stopFailedBody'), error)),
  })
  const settings = useQuery({
    queryKey: queryKeys.settings(connection?.gatewayUrl, connection?.deviceId),
    enabled: client !== undefined && active,
    staleTime: 60_000,
    queryFn: ({ signal }) => {
      if (client === undefined) throw new Error(message('subagent.invalidAddress'))
      return client.withSignal(signal).settingsDescribe()
    },
  })
  const sourceItems = useMemo(
    () => sessionWindow(mergeEventItems(history.data?.items ?? [], events.data?.items ?? [])).items,
    [events.data?.items, history.data?.items],
  )
  const { policy, entries, runningTurnStartedAt, showRunningDivider } = useConversationTranscript(
    sourceItems,
    settings.data,
  )
  const isSubagentRunning =
    active &&
    (runningTurnStartedAt !== undefined || (childEntry?.kind === 'child' && childEntry.activity === 'running'))
  useStreamingKeepAwake(isSubagentRunning)

  const invertedEntries = useMemo(() => [...entries].reverse(), [entries])
  const latestAnswer = useMemo(() => extractLatestSubagentAnswer(entries), [entries])

  const oneShotDone =
    childMode === 'one-shot' &&
    childEntry?.kind === 'child' &&
    childEntry.activity !== 'running' &&
    history.data !== undefined &&
    runningTurnStartedAt === undefined
  oneShotDoneRef.current = oneShotDone
  const lastRunningRef = useRef<{ childId: string | undefined; running: boolean } | undefined>(undefined)
  useEffect(() => {
    const isRunning = runningTurnStartedAt !== undefined
    const previous = lastRunningRef.current
    lastRunningRef.current = { childId, running: isRunning }
    if (
      previous !== undefined &&
      previous.childId === childId &&
      previous.running &&
      !isRunning &&
      childMode === 'one-shot' &&
      parentId !== undefined
    ) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.sessionSubagents(parentId) })
    }
  }, [childId, childMode, parentId, queryClient, runningTurnStartedAt])
  const disclosures = useConversationDisclosuresState(childId)
  const subagentDraftScope = `subagent:${parentId}:${childId}`
  const activeDraftScope = childMode === 'continuable' ? subagentDraftScope : parentId

  const openFilePreview = useCallback((rawPath: string) => {
    const parsed = parseWorkspaceInlineCodePath(rawPath)
    if (parsed !== undefined) {
      setPreviewTargetFile({
        path: parsed.path,
        ...(parsed.line === undefined ? {} : { line: parsed.line }),
      })
      return
    }
    setPreviewTargetFile({ path: rawPath })
  }, [])

  const quoteIntoTargetDraft = useCallback(
    (text: string) => {
      const targetScope = childMode === 'continuable' ? subagentDraftScope : parentId
      if (!targetScope) return
      const quoted = formatQuoteText(text)
      if (!quoted) return
      const store = useComposerDraftStore.getState()
      const current = store.drafts[targetScope] ?? ''
      store.setDraft(targetScope, current.trim() === '' ? `${quoted}\n\n` : `${quoted}\n\n${current}`)
      showSnackbar(
        childMode === 'continuable' ? message('conversation.quoted') : message('subagent.quotedToParentToast'),
      )
    },
    [childMode, parentId, subagentDraftScope],
  )

  const quoteResultToParentAndReturn = useCallback(() => {
    if (!parentId || !latestAnswer) return
    const quoted = formatQuoteText(latestAnswer)
    if (!quoted) return
    const store = useComposerDraftStore.getState()
    const current = store.drafts[parentId] ?? ''
    store.setDraft(parentId, current.trim() === '' ? `${quoted}\n\n` : `${quoted}\n\n${current}`)
    tapFeedback()
    showSnackbar(message('subagent.quotedToParentToast'))
    backToSession(parentId)
  }, [latestAnswer, parentId])

  const jumpToFindMatch = useCallback(
    (target: { entryKey: string; invertedIndex: number }) => {
      const forwardIndex = entries.findIndex((entry) => entry.key === target.entryKey)
      if (forwardIndex >= 0) {
        listRef.current?.scrollToIndex({ index: forwardIndex, animated: true, viewPosition: 0.3 })
      }
      setHighlightedKey(target.entryKey)
      if (highlightTimerRef.current !== undefined) clearTimeout(highlightTimerRef.current)
      highlightTimerRef.current = setTimeout(() => setHighlightedKey(undefined), 2200)
    },
    [entries],
  )

  const renderConversationRow = useCallback(
    (row: NativeConversationRow) =>
      row.kind === 'deliverables' ? (
        <NativeDeliverablesRow api={client} files={row.files} sessionId={parentId} />
      ) : row.kind === 'turn-trigger' ? (
        <NativeTurnTriggerRow
          contentBlocks={row.contentBlocks}
          rowKey={conversationRowKey(row)}
          source={row.source}
          text={row.text}
          time={row.time}
          trigger={row.trigger}
        />
      ) : (
        <MessageRow
          item={row}
          event={undefined}
          api={client}
          onOpenFile={openFilePreview}
          onQuote={quoteIntoTargetDraft}
          sessionId={parentId}
          settledReasoningPreview={policy.settledReasoningPreview}
        />
      ),
    [client, openFilePreview, parentId, policy.settledReasoningPreview, quoteIntoTargetDraft],
  )
  const renderStep = useCallback(
    (row: NativeProcessRow) => <NativeProcessGroup item={row} renderRow={renderConversationRow} />,
    [renderConversationRow],
  )
  const renderTurnMember = useCallback(
    (row: NativeTurnMemberRow) => (row.kind === 'process' ? renderStep(row) : renderConversationRow(row)),
    [renderConversationRow, renderStep],
  )
  const renderEntry = useCallback(
    ({ item }: { item: TranscriptListEntry }) => {
      const { row, gap } = item
      const highlighted = item.key === highlightedKey
      if (row.kind === 'turn' && row.continuation === true) {
        return (
          <View style={highlighted ? styles.searchHighlight : undefined}>
            <NativeTurnGroup gap={gap} item={row} renderRow={renderTurnMember} />
          </View>
        )
      }
      const content =
        row.kind === 'turn' ? (
          <NativeTurnGroup item={row} renderRow={renderTurnMember} />
        ) : row.kind === 'process' ? (
          renderStep(row)
        ) : (
          renderConversationRow(row)
        )
      return <View style={[CONVERSATION_GAP_STYLES[gap], highlighted && styles.searchHighlight]}>{content}</View>
    },
    [highlightedKey, renderConversationRow, renderStep, renderTurnMember, styles.searchHighlight],
  )
  const keyExtractor = useCallback((item: TranscriptListEntry) => item.key, [])
  const listFooter = useMemo(
    () =>
      runningTurnStartedAt === undefined ? null : (
        <View style={styles.turnStatusSlot}>
          <NativeTurnStatus showDivider={showRunningDivider} startedAt={runningTurnStartedAt} />
        </View>
      ),
    [runningTurnStartedAt, showRunningDivider, styles.turnStatusSlot],
  )
  const listEmpty = useMemo(
    () =>
      history.isPending ? (
        <SessionLoadingStage />
      ) : (
        <NativeEmptyState
          description={message('subagent.noMessagesDetail')}
          icon="skill-outline"
          title={message('subagent.noMessages')}
        />
      ),
    [history.isPending],
  )
  const modeTitle = childMode === 'continuable' ? message('subagent.title') : message('subagent.readOnlyTitle')
  const title = childLabel === undefined || childLabel === '' ? modeTitle : childLabel
  const parentCrumbLabel =
    parentTitle && parentTitle.trim() !== ''
      ? format('subagent.backToParentWithTitle', { title: parentTitle.trim() })
      : message('subagent.backToParent')

  return (
    <WorkspaceShell
      title={title}
      showMenu={false}
      headerMeta={
        ready ? (
          <View style={styles.metaBar}>
            <Pressable
              accessibilityLabel={parentCrumbLabel}
              accessibilityRole="button"
              hitSlop={6}
              onPress={() => backToSession(parentId)}
              style={({ pressed }) => [styles.parentPill, pressed && styles.pressed]}
            >
              <NativeIcon name="branch-outline" size={12} color={theme.colors.inkMuted} />
              <Text numberOfLines={1} style={styles.parentPillText}>
                {parentCrumbLabel}
              </Text>
            </Pressable>
            {latestAnswer && parentId ? (
              <Pressable
                accessibilityLabel={message('subagent.quoteToParent')}
                accessibilityRole="button"
                hitSlop={6}
                onPress={quoteResultToParentAndReturn}
                style={({ pressed }) => [styles.quoteParentPill, pressed && styles.pressed]}
              >
                <Text style={styles.quoteParentText}>{message('subagent.quoteToParent')}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : undefined
      }
      leftAction={
        <Pressable
          android_ripple={{ borderless: false }}
          accessibilityRole="button"
          accessibilityLabel={message('common.back')}
          hitSlop={8}
          onPress={() => backToSession(parentId)}
          style={({ pressed }) => [styles.headerAction, pressed && styles.pressed]}
        >
          <NativeIcon name="chevron-left-outline" color={theme.colors.ink} size={20} />
        </Pressable>
      }
      rightAction={
        ready ? (
          <View style={styles.headerActionsRow}>
            <Pressable
              android_ripple={{ borderless: false }}
              accessibilityRole="button"
              accessibilityLabel={message('subagent.outlineAction')}
              hitSlop={8}
              onPress={() => {
                tapFeedback()
                setOutlineOpen(true)
              }}
              style={({ pressed }) => [styles.headerAction, pressed && styles.pressed]}
            >
              <NativeIcon
                name="flat-list-outline"
                color={outlineOpen ? theme.colors.accent : theme.colors.inkMuted}
                size={18}
              />
            </Pressable>
            <Pressable
              android_ripple={{ borderless: false }}
              accessibilityRole="button"
              accessibilityLabel={message('conversation.findInSession')}
              hitSlop={8}
              onPress={() => {
                tapFeedback()
                setFindBarOpen((prev) => !prev)
              }}
              style={({ pressed }) => [styles.headerAction, pressed && styles.pressed]}
            >
              <NativeIcon
                name="search-outline"
                color={findBarOpen ? theme.colors.accent : theme.colors.inkMuted}
                size={18}
              />
            </Pressable>
          </View>
        ) : null
      }
    >
      {!ready ? (
        <Unavailable onBack={() => backToSession(parentId)} text={message('subagent.missingAddress')} />
      ) : (
        <NativeKeyboardAvoidingView
          style={styles.canvas}
          keyboardVerticalOffset={workspaceKeyboardVerticalOffset(insets.top, true)}
        >
          <NativeSessionOutlineSheet
            invertedEntries={invertedEntries}
            onClose={() => setOutlineOpen(false)}
            onJump={jumpToFindMatch}
            onOpenFile={openFilePreview}
            open={outlineOpen}
          />
          <NativeSessionFindBar
            hasMoreHistory={false}
            invertedEntries={invertedEntries}
            loadingMoreHistory={false}
            onClose={() => setFindBarOpen(false)}
            onJumpToMatch={jumpToFindMatch}
            onLoadOlder={() => undefined}
            open={findBarOpen}
          />
          <View style={styles.notice}>
            <NativeIcon name="agent-preset-outline" size={16} color={theme.colors.accentText} />
            <Text style={styles.noticeText}>
              {childMode === 'continuable'
                ? message('subagent.inheritedPermission')
                : message('subagent.oneShotNotice')}
            </Text>
            {childMode === 'continuable' ? (
              <Pressable
                android_ripple={{ borderless: false }}
                accessibilityRole="button"
                accessibilityLabel={message('subagent.stopAction')}
                accessibilityState={{ busy: interrupt.isPending }}
                disabled={interrupt.isPending}
                onPress={() => interrupt.mutate()}
                style={({ pressed }) => [styles.stopAction, pressed && styles.pressed]}
              >
                <NativeIcon name="stop-fill" size={15} color={theme.colors.danger} />
              </Pressable>
            ) : null}
          </View>
          {history.isError ? (
            <ErrorNotice
              text={withErrorContext(message('subagent.loadFailed'), history.error)}
              onRetry={() => void history.refetch()}
            />
          ) : null}
          <ConversationDisclosureContext.Provider value={disclosures}>
            <SurfaceErrorBoundary resetKey={`${parentId}:${childId}`}>
              {entries.length > 0 && history.isFetching ? <SessionSyncingPill /> : null}
              <FlashList
                ref={listRef}
                contentContainerStyle={styles.list}
                data={entries}
                drawDistance={500}
                getItemType={(entry) => entry.row.kind}
                keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
                keyboardShouldPersistTaps="handled"
                keyExtractor={keyExtractor}
                ListEmptyComponent={listEmpty}
                ListFooterComponent={listFooter}
                maintainVisibleContentPosition={{ autoscrollToBottomThreshold: 96 }}
                renderItem={renderEntry}
              />
            </SurfaceErrorBoundary>
          </ConversationDisclosureContext.Provider>
          {childMode === 'continuable' ? (
            <WorkspaceComposer
              key={childId ?? 'workspace'}
              draftScope={subagentDraftScope}
              disabled={!ready}
              placeholder={message('subagent.composerPlaceholder')}
              onSend={(content) => send.mutateAsync(content).then(() => undefined)}
              sending={send.isPending}
            />
          ) : null}
          {client && parentId ? (
            <NativeDeliverablePreviewSheet
              api={client}
              file={previewTargetFile}
              onCiteInChat={(path, line) => {
                if (!activeDraftScope) return
                const store = useComposerDraftStore.getState()
                const current = store.drafts[activeDraftScope] ?? ''
                store.setDraft(activeDraftScope, appendWorkspaceReferenceToDraft(current, path, line))
                showSnackbar(message('conversation.deliverableCitedToast'))
                setPreviewTargetFile(undefined)
              }}
              onClose={() => setPreviewTargetFile(undefined)}
              sessionId={parentId}
            />
          ) : null}
        </NativeKeyboardAvoidingView>
      )}
    </WorkspaceShell>
  )
}

function Unavailable({ onBack, text }: { onBack: () => void; text: string }): React.JSX.Element {
  return (
    <NativeEmptyState
      action={{
        icon: 'chevron-left-outline',
        label: message('common.back'),
        onPress: onBack,
      }}
      icon="link-off"
      title={text}
    />
  )
}

const makeStyles = (theme: AppTheme) =>
  StyleSheet.create({
    canvas: { flex: 1 },
    headerActionsRow: { alignItems: 'center', flexDirection: 'row', gap: 2 },
    headerAction: {
      alignItems: 'center',
      height: theme.touch.iconButton,
      justifyContent: 'center',
      width: theme.touch.iconButton,
    },
    metaBar: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 8,
      justifyContent: 'space-between',
      width: '100%',
    },
    parentPill: {
      alignItems: 'center',
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: theme.radius.pill,
      flexShrink: 1,
      flexDirection: 'row',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    parentPillText: { color: theme.colors.inkMuted, flexShrink: 1, fontSize: 11, lineHeight: 16 },
    quoteParentPill: {
      alignItems: 'center',
      backgroundColor: theme.colors.accentSoft,
      borderRadius: theme.radius.pill,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    quoteParentText: { color: theme.colors.accentText, fontSize: 11, fontWeight: '600', lineHeight: 16 },
    notice: {
      alignItems: 'center',
      backgroundColor: theme.colors.accentSoft,
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    noticeText: { color: theme.colors.inkTertiary, flex: 1, fontSize: 12, lineHeight: 18 },
    stopAction: {
      alignItems: 'center',
      height: theme.touch.iconButton,
      justifyContent: 'center',
      width: theme.touch.iconButton,
    },
    list: { paddingHorizontal: 20, paddingVertical: theme.spacing.lg },
    turnStatusSlot: { paddingBottom: 8, paddingTop: 16 },
    searchHighlight: {
      backgroundColor: theme.colors.accentSoft,
      borderRadius: theme.radius.md,
    },
    pressed: { opacity: 0.62 },
  })
