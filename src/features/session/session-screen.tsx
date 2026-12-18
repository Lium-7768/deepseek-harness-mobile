import { NativeKeyboardAvoidingView } from '@/components/native-keyboard-avoiding-view'
import { SurfaceErrorBoundary } from '@/components/surface-error-boundary'
import { MobileApi } from '@/api/mobile-api'
import type { ComposerDock } from '@/components/composer-dock-chips'
import { ConversationDisclosureContext, useConversationDisclosuresState } from '@/components/conversation-disclosure'
import { NativeTurnStatus } from '@/components/native-conversation-status'
import type { PreviewFileTarget } from '@/components/native-deliverable-preview-sheet'
import { NativeSessionFindBar } from '@/components/native-session-find-bar'
import { NativeSessionStarterCard } from '@/components/native-session-starter-card'
import { NativeTurnStepperDock } from '@/components/native-turn-stepper-dock'
import { NativeQuestionPromptRow } from '@/components/native-question-prompt-row'
import { planFromProjection } from '@/components/plan-logic'
import { firstParam, withErrorContext } from '@/components/route-params'
import { agentPresetLabel, readPermissionSelect, streamDropped } from '@/components/session-composer-logic'
import { sessionDisplayTitle } from '@/components/session-drawer-logic'
import { goalFromProjection, goalWithActivation } from '@/components/session-goal-logic'
import { SessionHeaderActions } from '@/components/session-header-actions'
import { resolveSessionLoadingMode } from '@/components/session-loading-logic'
import { SessionLoadingStage, SessionSyncingPill } from '@/components/native-session-loading'
import { ConnectionStatus, ErrorNotice, SessionDock, UnavailableState } from '@/components/session-screen-state'
import { makeSessionStyles } from '@/components/session-screen-styles'
import { shouldRefreshFromPull, unreadCountLabel } from '@/components/session-scroll-logic'
import { namespaceValue, readRecord, readString } from '@/components/settings/settings-shared'
import { teamTasks } from '@/components/team-task-logic'
import { todoFromProjection } from '@/components/todo-logic'
import { WorkspaceComposer } from '@/components/workspace-composer'
import { WorkspaceShell } from '@/components/workspace-shell'
import { workspaceKeyboardVerticalOffset } from '@/components/workspace-shell-logic'
import { useConversationTranscript, type TranscriptListEntry } from '@/hooks/use-conversation-transcript'
import { useSessionSelections } from '@/hooks/use-session-selections'
import { useStreamingKeepAwake } from '@/hooks/use-streaming-keep-awake'
import { useComposerDraftStore } from '@/state/composer-drafts'
import { t as message } from '@/locale'
import { useConnectionStore } from '@/state/connection'
import { useMobileSyncStore } from '@/state/mobile-sync'
import { useRouteSessionSelection } from '@/state/session-selection'
import { mergeEventItems } from '@/sync/event-items'
import { sessionWindow } from '@/sync/session-window'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import type { MobileSubagentEntry } from '@/types/mobile'
import { router, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  FlatList,
  Keyboard,
  Platform,
  RefreshControl,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ConversationLeadingBlocks } from './conversation-leading-blocks'
import { SessionComposerDocks, SessionScreenSheets } from './session-screen-overlays'
import { useConversationViewport } from './use-conversation-viewport'
import { useOlderHistoryPagination } from './use-older-history'
import { useSessionActions } from './use-session-actions'
import {
  buildSessionHeaderMenu,
  usePendingSearchJump,
  useSessionReadAndCompletionEffects,
} from './use-session-navigation'
import { useInitialRouteDraftSubmit, useSessionOutboxAndInlineRespond } from './use-session-outbox'
import { useSessionQueries } from './use-session-queries'
import { useSessionTranscriptRenderers } from './use-session-transcript-renderers'

export default function SessionScreen(): React.JSX.Element {
  const theme = useAppTheme()
  const s = useThemedStyles(makeSessionStyles)
  const { sessionId: rawSessionId, draft } = useLocalSearchParams<{
    sessionId?: string | string[]
    draft?: string | string[]
  }>()
  const sessionId = firstParam(rawSessionId)
  const connection = useConnectionStore((state) => state.connection)
  const insets = useSafeAreaInsets()
  const client = useMemo(() => (connection ? new MobileApi(connection) : undefined), [connection])
  const streamStatus = useMobileSyncStore((state) => state.status)
  const offline = streamDropped({ hasConnection: connection !== undefined, status: streamStatus })
  const [goalEditorOpen, setGoalEditorOpen] = useState(false)
  const [goalEditRequest, setGoalEditRequest] = useState(0)
  const [openDock, setOpenDock] = useState<ComposerDock | undefined>(undefined)
  const [catalogSheetOpen, setCatalogSheetOpen] = useState(false)
  const [outlineSheetOpen, setOutlineSheetOpen] = useState(false)
  const [findBarOpen, setFindBarOpen] = useState(false)
  const [workspaceFilesOpen, setWorkspaceFilesOpen] = useState(false)
  const [previewTargetFile, setPreviewTargetFile] = useState<PreviewFileTarget | undefined>(undefined)
  const [switchTransitioning, setSwitchTransitioning] = useState(false)
  const [keyboardOpen, setKeyboardOpen] = useState(false)
  const prevSessionIdRef = useRef(sessionId)
  const noteOlderPageLoadedRef = useRef<() => void>(() => undefined)
  const noteSendRef = useRef<() => void>(() => undefined)

  useEffect(() => {
    setGoalEditorOpen(false)
    setGoalEditRequest(0)
    setOpenDock(undefined)
    setFindBarOpen(false)
    if (prevSessionIdRef.current !== sessionId) {
      prevSessionIdRef.current = sessionId
      setSwitchTransitioning(true)
      const timer = setTimeout(() => setSwitchTransitioning(false), 380)
      return () => clearTimeout(timer)
    }
    return undefined
  }, [sessionId])

  const ready = Boolean(client && sessionId)
  const {
    bootstrap,
    history,
    goal: liveGoal,
    events,
    queue,
    jobs,
    subagents,
    interactions,
    activeSession,
    models,
    presets,
    commands,
    skills,
    settings,
  } = useSessionQueries(client, connection, sessionId)

  useEffect(() => {
    if (!switchTransitioning) return
    if (!bootstrap.isFetching && !history.isFetching && !events.isFetching) {
      setSwitchTransitioning(false)
    }
  }, [bootstrap.isFetching, events.isFetching, history.isFetching, switchTransitioning])

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow'
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide'
    const onShow = Keyboard.addListener(showEvent, () => {
      setKeyboardOpen(true)
      setOpenDock(undefined)
    })
    const onHide = Keyboard.addListener(hideEvent, () => {
      setKeyboardOpen(false)
    })
    return () => {
      onShow.remove()
      onHide.remove()
    }
  }, [])

  const busyEnter: 'queue' | 'steer' =
    readString(readRecord(namespaceValue(settings.data, 'ui-conversation'))?.busyEnter) === 'steer' ? 'steer' : 'queue'
  const sessionTitle = sessionDisplayTitle(activeSession)
  const busyEnterRef = useRef(busyEnter)
  busyEnterRef.current = busyEnter

  const {
    branch,
    send,
    continueTurn,
    exitPlan,
    updateQueue,
    cancel,
    goalMutation,
    createGoalMutation,
    interruptSubagent,
  } = useSessionActions(
    client,
    sessionId,
    () => noteSendRef.current(),
    () => busyEnterRef.current,
  )
  const branchFromMessage = branch.mutate

  const recentWindow = useMemo(
    () => sessionWindow(mergeEventItems(history.data?.items ?? [], events.data?.items ?? [])),
    [history.data?.items, events.data?.items],
  )
  const { exhaustedOlderHistory, loadOlder, olderHasMore, olderItems, resetOlderPagination } =
    useOlderHistoryPagination({
      client,
      onPageLoaded: () => noteOlderPageLoadedRef.current(),
      recentItems: recentWindow.items,
      sessionId,
    })
  const loadOlderMutateAsync = loadOlder.mutateAsync

  useRouteSessionSelection(sessionId)
  useInitialRouteDraftSubmit({ client, draft, onSubmitText: send.mutate, sessionId })

  const sourceItems = useMemo(() => mergeEventItems(olderItems, recentWindow.items), [olderItems, recentWindow])
  const { policy, messages, displayRows, invertedEntries, runningTurnStartedAt, showRunningDivider } =
    useConversationTranscript(sourceItems, settings.data)
  const viewport = useConversationViewport<TranscriptListEntry>({ sessionId, messageCount: messages.length })
  const {
    listRef,
    showReturnToLatest,
    unseenCount,
    pinToLatest,
    beginReaderScroll,
    beginMomentumScroll,
    settleReaderScroll,
    settleMomentumScroll,
    handleScroll,
    isAwayFromLatest,
    isAtHistoryRunway,
    noteOlderPageLoaded,
    noteSend,
    resetForSession,
    handleContentSizeChange,
  } = viewport
  noteOlderPageLoadedRef.current = noteOlderPageLoaded
  noteSendRef.current = noteSend

  const [refreshing, setRefreshing] = useState(false)
  const refreshFromPull = useCallback(async (): Promise<void> => {
    if (!shouldRefreshFromPull({ refreshing, loadingOlder: loadOlder.isPending })) return
    setRefreshing(true)
    try {
      await Promise.all([
        history.refetch(),
        events.refetch(),
        queue.refetch(),
        jobs.refetch(),
        subagents.refetch(),
        interactions.refetch(),
      ])
      if (!isAwayFromLatest()) pinToLatest()
    } catch {
      // Query hooks surface their own error states.
    } finally {
      setRefreshing(false)
    }
  }, [
    events,
    history,
    interactions,
    isAwayFromLatest,
    jobs,
    loadOlder.isPending,
    pinToLatest,
    queue,
    refreshing,
    subagents,
  ])

  const refetchAll = useCallback((): void => {
    void refreshFromPull()
  }, [refreshFromPull])
  const returnToLatest = useCallback((): void => pinToLatest({ scroll: true }), [pinToLatest])
  const openSubagent = useCallback(
    (entry: MobileSubagentEntry): void => {
      if (entry.kind !== 'child') return
      void router.push({
        pathname: '/session/[sessionId]/subagent',
        params: { mode: entry.mode, parentSessionId: sessionId, sessionId: entry.id },
      })
    },
    [sessionId],
  )
  const interruptSubagentHandler = useCallback(
    (entry: MobileSubagentEntry): void => interruptSubagent.mutate(entry.id),
    [interruptSubagent],
  )
  const loadOlderManually = useCallback((): void => {
    void loadOlderMutateAsync({ manual: true, sessionId }).catch(() => undefined)
  }, [loadOlderMutateAsync, sessionId])

  useEffect(() => {
    setCatalogSheetOpen(false)
    resetOlderPagination()
    resetForSession(sessionId)
  }, [resetForSession, resetOlderPagination, sessionId])

  const boardTasks = useMemo(() => teamTasks(history.data?.projections?.values), [history.data?.projections?.values])
  const { flushSessionOutbox, holdInlineInteraction, removeOutboxItem, respondInlineInteraction, sessionOutbox } =
    useSessionOutboxAndInlineRespond({
      client,
      connection,
      onSendOutboxPrompt: send.mutateAsync,
      sessionId,
      streamStatus,
    })

  const exportingLog = useRef(false)
  const hasMoreHistory =
    olderHasMore ??
    (recentWindow.truncated || events.data?.windowStartSeq !== undefined || history.data?.hasMore === true)
  const { highlightedEntryKey, jumpToTranscriptEntry } = usePendingSearchJump({
    exhaustedOlderHistory,
    hasMoreHistory,
    historyPending: history.isPending,
    invertedEntries,
    listRef,
    loadOlderMutateAsync,
    loadOlderPending: loadOlder.isPending,
    sessionId,
  })
  const disclosures = useConversationDisclosuresState(sessionId)
  const { keyExtractor, renderItem } = useSessionTranscriptRenderers({
    branchFromMessage,
    client,
    highlightedEntryKey,
    onOpenPreviewFile: setPreviewTargetFile,
    searchHighlightStyle: s.searchHighlight,
    sessionId,
    settledReasoningPreview: policy.settledReasoningPreview,
    sourceItems,
  })

  const actions = interactions.data?.items.length ?? 0
  const jobItems = jobs.data?.items ?? []
  const childSubagents = (subagents.data?.entries ?? []).filter((entry) => entry.kind === 'child')
  const headerCounts = {
    jobs: jobItems.length,
    runningJobs: jobItems.filter((job) => job.status === 'running' || job.status === 'queued').length,
    subagents: childSubagents.length,
    runningSubagents: childSubagents.filter((entry) => entry.activity === 'running').length,
  }
  const headerMenu = buildSessionHeaderMenu({
    client,
    exportingLog,
    headerCounts,
    onOpenCatalog: () => setCatalogSheetOpen(true),
    onOpenFind: () => setFindBarOpen(true),
    onOpenOutline: () => setOutlineSheetOpen(true),
    onOpenWorkspaceFiles: () => setWorkspaceFilesOpen(true),
    sessionId,
    sessionTitle,
  })
  const pendingQuestions = useMemo(
    () =>
      (interactions.data?.items ?? []).flatMap((item) =>
        item.type === 'question/requested' ? item.payload.questions : [],
      ),
    [interactions.data?.items],
  )
  const goal = goalWithActivation(
    goalFromProjection(history.data?.projections?.values),
    liveGoal.isError ? undefined : liveGoal.data?.goal,
  )
  const todos = todoFromProjection(history.data?.projections?.values)
  const queuedCount = queue.data?.items.filter((item) => item.placement === 'queued').length ?? 0
  const plan = planFromProjection(history.data?.projections?.values)
  const projectedContinuation = history.data?.projections?.values?.conversationContinuation
  const continuationSeq =
    typeof projectedContinuation === 'number'
      ? projectedContinuation
      : projectedContinuation === null
        ? null
        : (activeSession?.continuationSeq ?? null)
  const reportedStatus = events.data?.status ?? message('conversation.connecting')
  const running =
    reportedStatus === 'running' ||
    runningTurnStartedAt !== undefined ||
    (events.data === undefined && activeSession?.running === true)
  const status = running ? 'running' : reportedStatus
  useStreamingKeepAwake(running)

  useSessionReadAndCompletionEffects({
    client,
    rowCount: displayRows.length,
    running,
    sessionId,
  })

  const clearGoalEditRequest = useCallback(() => setGoalEditRequest(0), [])
  const lookupReferences = useMemo(
    () =>
      client === undefined || sessionId === undefined
        ? undefined
        : (query: string, signal: AbortSignal) => client.withSignal(signal).sessionReferences(sessionId, query),
    [client, sessionId],
  )
  const hasTodoDock = todos !== undefined && todos.length > 0
  const hasGoalDock = goal !== undefined && goal.phase !== 'complete'
  const hasQueueDock = queuedCount > 0
  const effectiveOpenDock: ComposerDock | undefined =
    (openDock === 'todo' && hasTodoDock) ||
    (openDock === 'goal' && hasGoalDock) ||
    (openDock === 'queue' && hasQueueDock)
      ? openDock
      : undefined
  const selections = useSessionSelections({
    client,
    sessionId,
    permissions: readPermissionSelect(history.data?.projections?.values.permissions),
    model: models.data?.current,
    agentPreset: activeSession?.agentPreset,
    eventsError: events.isError || history.isError,
    eventsPending: events.isPending || history.isPending,
    eventsStale: events.isStale,
    status,
    unavailable: !ready || send.isPending || cancel.isPending,
  })
  const loadingMode = resolveSessionLoadingMode({
    bootstrapPending: bootstrap.isFetching,
    entryCount: invertedEntries.length,
    eventsFetching: events.isFetching,
    historyError: history.isError,
    historyFetching: history.isFetching,
    historyPending: history.isPending,
    manualRefreshing: refreshing,
    running,
    switchTransitioning,
  })
  const displayStatus =
    !connection || streamStatus === 'disconnected'
      ? 'disconnected'
      : streamStatus === 'connecting'
        ? 'connecting'
        : status

  const listHeader = useMemo(
    () => (
      <>
        <NativeQuestionPromptRow
          onOpen={() => {
            if (sessionId === undefined) return
            router.push({ pathname: '/session/[sessionId]/interactions', params: { sessionId } })
          }}
          questions={pendingQuestions}
        />
        {status === 'running' ? (
          <View style={s.turnStatusSlot}>
            <NativeTurnStatus showDivider={showRunningDivider} startedAt={runningTurnStartedAt} />
          </View>
        ) : null}
      </>
    ),
    [pendingQuestions, runningTurnStartedAt, s.turnStatusSlot, sessionId, showRunningDivider, status],
  )
  const listFooter = useMemo(
    () => (
      <ConversationLeadingBlocks
        hasMoreHistory={hasMoreHistory}
        interruptingId={interruptSubagent.isPending ? interruptSubagent.variables : undefined}
        jobs={jobs.data?.items ?? []}
        olderState={{ failed: loadOlder.isError, pending: loadOlder.isPending }}
        onInterruptSubagent={interruptSubagentHandler}
        onLoadOlder={loadOlderManually}
        onOpenSubagent={openSubagent}
        showOlderControl={!history.isPending && displayRows.length > 0}
        sourceItems={sourceItems}
        subagents={subagents.data?.entries ?? []}
        tasks={boardTasks}
      />
    ),
    [
      boardTasks,
      displayRows.length,
      hasMoreHistory,
      history.isPending,
      interruptSubagent.isPending,
      interruptSubagent.variables,
      interruptSubagentHandler,
      jobs.data?.items,
      loadOlder.isError,
      loadOlder.isPending,
      loadOlderManually,
      openSubagent,
      sourceItems,
      subagents.data?.entries,
    ],
  )

  const unreadBadge = unreadCountLabel(unseenCount)

  return (
    <ConversationDisclosureContext.Provider value={disclosures}>
      <WorkspaceShell
        title={sessionTitle}
        rightAction={
          <View style={s.headerActions}>
            <SessionHeaderActions
              counts={headerCounts}
              modeLabel={agentPresetLabel(activeSession?.agentPreset)}
              menu={headerMenu}
              onOpenJobs={() => setCatalogSheetOpen(true)}
              onOpenSubagents={() => setCatalogSheetOpen(true)}
              onOpenPending={() => {
                if (sessionId === undefined) return
                router.push({ pathname: '/session/[sessionId]/interactions', params: { sessionId } })
              }}
              pending={actions}
            />
            <ConnectionStatus onPress={refetchAll} status={displayStatus} />
          </View>
        }
      >
        <NativeKeyboardAvoidingView
          keyboardVerticalOffset={workspaceKeyboardVerticalOffset(insets.top, false)}
          style={s.canvas}
        >
          {!connection ? (
            <UnavailableState
              message={message('drawer.connectFirstBody')}
              action={message('conversation.goConnect')}
              onPress={() => router.replace('/connect')}
            />
          ) : !sessionId ? (
            <UnavailableState
              message={message('conversation.missingSessionId')}
              action={message('conversation.backToWorkspace')}
              onPress={() => router.replace('/workspace')}
            />
          ) : (
            <>
              {history.isError || events.isError || interactions.isError ? (
                <ErrorNotice
                  text={withErrorContext(
                    message('conversation.refreshFailed'),
                    history.error ?? events.error ?? interactions.error,
                  )}
                  onRetry={() => {
                    if (history.isError) void history.refetch()
                    if (events.isError) void events.refetch()
                    if (interactions.isError) void interactions.refetch()
                  }}
                />
              ) : null}
              <View style={s.listStage}>
                <NativeSessionFindBar
                  hasMoreHistory={hasMoreHistory}
                  invertedEntries={invertedEntries}
                  loadingMoreHistory={loadOlder.isPending}
                  onClose={() => setFindBarOpen(false)}
                  onJumpToMatch={jumpToTranscriptEntry}
                  onLoadOlder={() => {
                    void loadOlderMutateAsync({ manual: false, sessionId }).catch(() => undefined)
                  }}
                  open={findBarOpen}
                />
                {loadingMode === 'syncing' && !findBarOpen ? <SessionSyncingPill /> : null}
                <SurfaceErrorBoundary resetKey={sessionId}>
                  {loadingMode === 'skeleton' ? (
                    <SessionLoadingStage />
                  ) : loadingMode === 'starter' ? (
                    <NativeSessionStarterCard
                      onBrowseFiles={client !== undefined ? () => setWorkspaceFilesOpen(true) : undefined}
                      onInsertMention={() => {
                        const cur = useComposerDraftStore.getState().drafts[sessionId] ?? ''
                        const sep = cur.length > 0 && !/\s$/.test(cur) ? ' ' : ''
                        useComposerDraftStore.getState().setDraft(sessionId, `${cur}${sep}@`)
                      }}
                      onInsertSlash={() => {
                        useComposerDraftStore.getState().setDraft(sessionId, '/')
                      }}
                      onSetGoal={() => {
                        if (goal && goal.phase !== 'complete') {
                          setOpenDock('goal')
                          setGoalEditRequest((value) => value + 1)
                        } else {
                          setGoalEditorOpen(true)
                        }
                      }}
                      workspaceDir={
                        typeof activeSession?.workspaceDir === 'string' ? activeSession.workspaceDir : undefined
                      }
                    />
                  ) : (
                    <FlatList
                      style={s.listView}
                      ref={listRef}
                      inverted
                      data={invertedEntries}
                      keyExtractor={keyExtractor}
                      initialNumToRender={12}
                      maxToRenderPerBatch={8}
                      updateCellsBatchingPeriod={32}
                      windowSize={invertedEntries.length > 80 ? 7 : 11}
                      removeClippedSubviews={Platform.OS === 'ios' && invertedEntries.length > 60}
                      onScrollToIndexFailed={(info) => {
                        const approxOffset = Math.max(0, info.averageItemLength * info.index)
                        listRef.current?.scrollToOffset({ animated: false, offset: approxOffset })
                        setTimeout(() => {
                          listRef.current?.scrollToIndex({ animated: true, index: info.index, viewPosition: 0.5 })
                        }, 120)
                      }}
                      renderItem={renderItem}
                      contentContainerStyle={s.list}
                      keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
                      keyboardShouldPersistTaps="handled"
                      refreshControl={
                        <RefreshControl
                          colors={[theme.colors.accent]}
                          onRefresh={() => void refreshFromPull()}
                          refreshing={refreshing}
                          tintColor={theme.colors.accent}
                        />
                      }
                      showsVerticalScrollIndicator={false}
                      ListFooterComponent={listFooter}
                      ListHeaderComponent={listHeader}
                      ListEmptyComponent={<Text style={s.empty}>{message('conversation.noMessages')}</Text>}
                      onContentSizeChange={(_width: number, height: number) => handleContentSizeChange(height)}
                      onMomentumScrollBegin={beginMomentumScroll}
                      onMomentumScrollEnd={settleMomentumScroll}
                      onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
                        handleScroll(event)
                        if (
                          isAtHistoryRunway({
                            hasMore: hasMoreHistory && !history.isPending && displayRows.length > 0,
                            loading: loadOlder.isPending,
                            exhausted: exhaustedOlderHistory.current,
                          })
                        )
                          void loadOlderMutateAsync({ manual: false, sessionId }).catch(() => undefined)
                      }}
                      onScrollBeginDrag={beginReaderScroll}
                      onScrollEndDrag={settleReaderScroll}
                      scrollEventThrottle={16}
                    />
                  )}
                </SurfaceErrorBoundary>
                <NativeTurnStepperDock
                  invertedEntries={invertedEntries}
                  onJumpToEntry={jumpToTranscriptEntry}
                  onReturnToLatest={returnToLatest}
                  unreadBadge={unreadBadge}
                  visible={showReturnToLatest}
                />
              </View>
              <SessionScreenSheets
                catalogSheetOpen={catalogSheetOpen}
                client={client}
                createGoalPending={createGoalMutation.isPending}
                goalEditorOpen={goalEditorOpen}
                invertedEntries={invertedEntries}
                jobItems={jobItems}
                onCloseCatalog={() => setCatalogSheetOpen(false)}
                onCloseGoalEditor={() => setGoalEditorOpen(false)}
                onCloseOutline={() => setOutlineSheetOpen(false)}
                onClosePreview={() => setPreviewTargetFile(undefined)}
                onCloseWorkspaceFiles={() => setWorkspaceFilesOpen(false)}
                onCreateGoal={(objective) => createGoalMutation.mutateAsync(objective).then(() => undefined)}
                onInterruptSubagent={interruptSubagentHandler}
                onJobsChanged={() => void jobs.refetch()}
                onJumpToEntry={jumpToTranscriptEntry}
                onSelectPreviewFile={setPreviewTargetFile}
                outlineSheetOpen={outlineSheetOpen}
                previewTargetFile={previewTargetFile}
                sessionId={sessionId}
                subagents={subagents.data?.entries ?? []}
                workspaceFilesOpen={workspaceFilesOpen}
              />
              <WorkspaceComposer
                key={sessionId ?? 'workspace'}
                agentPreset={activeSession?.agentPreset}
                model={models.data?.current}
                onOpenGoal={() => {
                  if (goal && goal.phase !== 'complete') {
                    setOpenDock('goal')
                    setGoalEditRequest((value) => value + 1)
                  } else {
                    setGoalEditorOpen(true)
                  }
                }}
                header={
                  hasTodoDock ||
                  hasGoalDock ||
                  hasQueueDock ||
                  (interactions.data?.items?.length ?? 0) > 0 ||
                  sessionOutbox.length > 0 ? (
                    <SessionComposerDocks
                      effectiveOpenDock={effectiveOpenDock}
                      flushSessionOutbox={flushSessionOutbox}
                      goal={goal}
                      goalEditRequest={goalEditRequest}
                      goalPending={goalMutation.isPending}
                      hasGoalDock={hasGoalDock}
                      hasQueueDock={hasQueueDock}
                      hasTodoDock={hasTodoDock}
                      interactions={interactions.data?.items ?? []}
                      keyboardOpen={keyboardOpen}
                      onClearGoalEditRequest={clearGoalEditRequest}
                      onMutateGoal={(action, ref, objective) =>
                        goalMutation.mutateAsync({ action, ref, objective }).then(() => undefined)
                      }
                      onHoldInteraction={holdInlineInteraction}
                      onRespondInteraction={(rpcId, result) => respondInlineInteraction.mutate({ rpcId, result })}
                      onSendOutboxContent={(c) => send.mutateAsync(c)}
                      onToggleDock={(dock) => setOpenDock((current) => (current === dock ? undefined : dock))}
                      onUpdateQueue={(itemId, action) =>
                        updateQueue.mutateAsync({ itemId, action }).then(() => undefined)
                      }
                      queueItems={queue.data?.items ?? []}
                      queuedCount={queuedCount}
                      removeOutboxItem={removeOutboxItem}
                      respondingInteraction={respondInlineInteraction.isPending}
                      running={status === 'running'}
                      sessionId={sessionId}
                      sessionOutbox={sessionOutbox}
                      todos={todos}
                    />
                  ) : undefined
                }
                placeholder={message('conversation.composerPlaceholder')}
                onSend={(content) => send.mutateAsync(content).then(() => undefined)}
                onCancel={() => cancel.mutate()}
                canContinue={continuationSeq !== null && queuedCount === 0 && actions === 0}
                continuing={continueTurn.isPending}
                onContinue={() => continueTurn.mutate()}
                onExitPlan={() => exitPlan.mutateAsync().then(() => undefined)}
                commands={commands.data}
                skills={skills.data}
                lookupReferences={lookupReferences}
                permissions={readPermissionSelect(history.data?.projections?.values.permissions)}
                plan={plan}
                sessionId={sessionId}
                cancelling={cancel.isPending}
                busyEnter={busyEnter}
                disabled={!ready}
                offline={offline}
                sending={send.isPending}
                running={status === 'running'}
                modelCatalog={models.data}
                modelCatalogError={models.isError}
                modelCatalogLoading={models.isPending}
                onRetryModels={() => models.refetch()}
                selectionPending={selections.pending}
                onSelectMode={selections.selectPreset}
                onSelectModel={selections.selectModel}
                onSelectPermission={selections.selectPermission}
                permissionLocked={selections.permissionLocked}
                presets={presets.data?.presets}
                footer={
                  <SessionDock
                    items={sourceItems}
                    performanceUsage={policy.performanceUsage}
                    projectionValues={history.data?.projections?.values}
                  />
                }
              />
            </>
          )}
        </NativeKeyboardAvoidingView>
      </WorkspaceShell>
    </ConversationDisclosureContext.Provider>
  )
}
