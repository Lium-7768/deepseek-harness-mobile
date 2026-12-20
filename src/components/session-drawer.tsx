import { NativeKeyboardAvoidingView } from '@/components/native-keyboard-avoiding-view'
import { MobileApi } from '@/api/mobile-api'
import { queryKeys } from '@/api/query-keys'
import { tapFeedback } from '@/components/haptics'
import { DrawerViewMenu } from '@/components/drawer-view-menu'
import {
  drawerSearchResults,
  drawerViewRows,
  initialDrawerOrders,
  moveDrawerSession,
  resolveCollapsedWorkspaceKeys,
  workspaceReorderTarget,
  workspaceSessionReorderTarget,
} from '@/components/drawer-view-logic'
import { defaultDrawerView, useDrawerViewStore } from '@/state/drawer-view'
import { showSnackbar } from '@/state/snackbar'
import {
  raiseWatermarks,
  runningSubagentCounts,
  SESSION_WATERMARK_BASE,
  sessionDisplayTitle,
  sessionIdFromRoute,
} from '@/components/session-drawer-logic'
import { SessionDrawerList } from '@/components/session-drawer-list'
import { SessionDrawerHeader } from '@/components/session-drawer-header'
import { SessionDrawerOverlays, type DrawerConfirmState } from '@/components/session-drawer-overlays'
import { makeSessionDrawerStyles } from '@/components/session-drawer-styles'
import { shareSessionLog } from '@/export/session-log-share'
import { format, t as message } from '@/locale'
import { noteReadState, setConversationCovered } from '@/state/completion-notices'
import { profileIdOf } from '@/state/connection-profiles'
import { useConnectionStore } from '@/state/connection'
import { useMobileSyncStore } from '@/state/mobile-sync'
import { useSessionSelectionStore } from '@/state/session-selection'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import { sidebarWashOpacity } from '@/theme/tokens'
import type { MobileSessionSearchItem, SessionListPayload, SessionSummary } from '@/types/mobile'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as Clipboard from 'expo-clipboard'
import { router } from 'expo-router'
import { useDrawerStatus, type DrawerContentComponentProps } from 'expo-router/drawer'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Keyboard, View } from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'

/**
 * Renders the root Expo Router drawer content for session navigation.
 *
 * The root drawer owns opening, closing, and animation. This component owns only
 * the session query and the list presentation, so the workspace cannot mount a
 * second modal drawer.
 *
 * @param props - Navigation state and helpers supplied by the root drawer.
 * @returns The native session drawer content.
 */
/** Shortest window the manual sync spinner stays on screen. */
const SYNC_FEEDBACK_MS = 900

/** Stable stand-in while the list query has no data, so a memo keyed on the items holds. */
const EMPTY_SESSIONS: readonly SessionSummary[] = []

const EMPTY_WORKSPACES: NonNullable<SessionListPayload['workspaces']> = []
const EMPTY_SEARCH_HITS: MobileSessionSearchItem[] = []

export function SessionDrawer(props: DrawerContentComponentProps): React.JSX.Element {
  const theme = useAppTheme()
  const insets = useSafeAreaInsets()
  const styles = useThemedStyles(makeSessionDrawerStyles)
  const { navigation, state } = props
  const drawerStatus = useDrawerStatus()
  // The drawer sits over the transcript rather than replacing it, so a turn that ends
  // while it is open still earns a notice.
  useEffect(() => {
    setConversationCovered(drawerStatus === 'open')
    return () => setConversationCovered(false)
  }, [drawerStatus])
  const [searchOpen, setSearchOpen] = useState(false)
  const [confirm, setConfirm] = useState<DrawerConfirmState>(undefined)
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedText(search.trim(), 250)
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [addWorkspaceOpen, setAddWorkspaceOpen] = useState(false)
  const [addingWorkspace, setAddingWorkspace] = useState(false)

  const [groupExpansion, setGroupExpansion] = useState<Record<string, boolean>>({})
  const [watermarks, setWatermarks] = useState<Record<string, number>>({})
  const [revealSessionId, setRevealSessionId] = useState<string | undefined>()
  const [expandedWorkspaceId, setExpandedWorkspaceId] = useState<string | undefined>()
  const connection = useConnectionStore((value) => value.connection)
  const profiles = useConnectionStore((value) => value.profiles)
  const switchProfile = useConnectionStore((value) => value.switchProfile)
  const [hostPickerOpen, setHostPickerOpen] = useState(false)
  const activeProfile = profiles.find((p) => connection !== undefined && p.id === profileIdOf(connection))
  const scope = JSON.stringify([connection?.gatewayUrl, connection?.deviceId])
  const view = useDrawerViewStore((state) => state.views[scope] ?? defaultDrawerView)
  const updateView = useDrawerViewStore((state) => state.update)
  const { groupBy, orderBy, archivedFilter } = view
  useEffect(() => {
    void useDrawerViewStore.getState().initialize()
  }, [])
  const clearSearch = (): void => {
    setSearch('')
    setSearchOpen(false)
    Keyboard.dismiss()
  }
  useEffect(() => {
    if (drawerStatus === 'closed') {
      setOptionsOpen(false)
      setSearch('')
      setSearchOpen(false)
    }
  }, [drawerStatus])

  // The manual-sync flag lives in the transport store: restarting the stream can
  // remount this content, and a component-local flag would lose the spinner.
  const syncing = useMobileSyncStore((value) => value.syncing)
  const setSyncing = useMobileSyncStore((value) => value.setSyncing)
  const selectSession = useSessionSelectionStore((value) => value.selectSession)
  const setPendingSearchTarget = useSessionSelectionStore((value) => value.setPendingSearchTarget)
  const queryClient = useQueryClient()
  // The drawer opens onto whatever the list already holds. A refresh on open
  // would replace the rows the thumb is aiming at, and the session mutations
  // below invalidate this key themselves, so freshness never depends on a pull.
  const query = useQuery({
    queryKey: queryKeys.sessionList(connection?.gatewayUrl, connection?.deviceId),
    enabled: Boolean(connection),
    queryFn: ({ signal }) => new MobileApi(requireConnection(connection)).withSignal(signal).listSessions(),
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    staleTime: 30_000,
  })
  const contentSearch = useQuery({
    queryKey: queryKeys.sessionSearch(connection?.gatewayUrl, connection?.deviceId, debouncedSearch),
    enabled: Boolean(connection) && debouncedSearch.length > 0 && debouncedSearch === search.trim(),
    queryFn: ({ signal }) =>
      new MobileApi(requireConnection(connection)).withSignal(signal).searchSessions(debouncedSearch),
  })
  const currentSessionId = currentSessionFromState(state)
  const [switchingSessionId, setSwitchingSessionId] = useState<string | undefined>(undefined)
  useEffect(() => {
    if (switchingSessionId !== undefined && currentSessionId === switchingSessionId) {
      setSwitchingSessionId(undefined)
    }
  }, [currentSessionId, switchingSessionId])
  const archivedSessionIds = useMemo(
    () => new Set(query.data?.archivedSessionIds ?? []),
    [query.data?.archivedSessionIds],
  )
  const pinnedSessionIds = useMemo(() => new Set(query.data?.pinnedSessionIds ?? []), [query.data?.pinnedSessionIds])
  const allSessions = query.data?.items ?? EMPTY_SESSIONS
  const runningSubagents = useMemo(() => runningSubagentCounts(allSessions), [allSessions])
  const workspaces = query.data?.workspaces ?? EMPTY_WORKSPACES
  const searchActive = search.trim().length > 0
  const remoteCurrent = debouncedSearch === search.trim()
  const remoteHits = remoteCurrent ? (contentSearch.data?.items ?? EMPTY_SEARCH_HITS) : EMPTY_SEARCH_HITS
  const searchResults = useMemo(
    () => drawerSearchResults(allSessions, workspaces, search, archivedSessionIds, archivedFilter, remoteHits),
    [allSessions, archivedFilter, archivedSessionIds, remoteHits, search, workspaces],
  )
  const searchPending = !remoteCurrent || contentSearch.isPending || contentSearch.isFetching
  const hasUngroupedSessions = useMemo(() => {
    const groupedIds = new Set(workspaces.flatMap((ws) => ws.sessionIds))
    return allSessions.some((session) => !groupedIds.has(session.sessionId))
  }, [allSessions, workspaces])
  const collapsedWorkspaceKeys = useMemo(
    () =>
      resolveCollapsedWorkspaceKeys(
        workspaces,
        groupExpansion,
        currentSessionId,
        revealSessionId,
        hasUngroupedSessions,
      ),
    [currentSessionId, groupExpansion, hasUngroupedSessions, revealSessionId, workspaces],
  )
  const { baselines, rows, visibleRows } = useMemo(
    () =>
      drawerViewRows(
        allSessions,
        workspaces,
        archivedSessionIds,
        view,
        currentSessionId,
        collapsedWorkspaceKeys,
        pinnedSessionIds,
        watermarks,
        runningSubagents,
        revealSessionId,
      ),
    [
      allSessions,
      archivedSessionIds,
      collapsedWorkspaceKeys,
      currentSessionId,
      pinnedSessionIds,
      revealSessionId,
      runningSubagents,
      view,
      watermarks,
      workspaces,
    ],
  )
  useEffect(() => {
    const visibleBaselines = new Map<string, number>()
    for (const [key, watermark] of baselines) {
      if (!collapsedWorkspaceKeys.has(key)) visibleBaselines.set(key, watermark)
    }
    setWatermarks((current) => {
      const next = raiseWatermarks(current, visibleBaselines)
      return next === current ? current : { ...next }
    })
  }, [baselines, collapsedWorkspaceKeys])
  const pickOrder = (next: 'manual' | 'updated'): void => {
    updateView(scope, {
      orderBy: next,
      ...(next === 'manual' ? { orders: initialDrawerOrders(allSessions, workspaces, view.orders) } : {}),
    })
  }
  const moveSession = (id: string, direction: -1 | 1): void => {
    const nextOrders = moveDrawerSession(allSessions, workspaces, archivedSessionIds, view, id, direction)
    if (nextOrders === view.orders) return
    updateView(scope, { orders: nextOrders })
    const target = workspaceSessionReorderTarget(workspaces, nextOrders, groupBy, id)
    if (target === undefined || connection === undefined) return
    void new MobileApi(connection)
      .reorderWorkspaceSession(target.workspaceId, id, target.beforeSessionId)
      .then(async (updated) => {
        updateView(scope, {
          orders: {
            ...(useDrawerViewStore.getState().views[scope]?.orders ?? nextOrders),
            [target.workspaceId]: updated.workspace.sessionIds,
          },
        })
        await refreshSessions()
      })
      .catch((error) =>
        Alert.alert(message('drawer.reorderFailed'), error instanceof Error ? error.message : message('common.retry')),
      )
  }
  const moveWorkspace = async (workspaceId: string, direction: -1 | 1): Promise<void> => {
    const target = workspaceReorderTarget(workspaces, groupBy, workspaceId, direction)
    if (target === undefined) return
    try {
      await new MobileApi(requireConnection(connection)).reorderWorkspace(workspaceId, target.beforeWorkspaceId)
      tapFeedback()
      await refreshSessions()
    } catch (error) {
      Alert.alert(message('drawer.reorderFailed'), error instanceof Error ? error.message : message('common.retry'))
    }
  }

  // The vendored drawer only honours CLOSE_DRAWER when it is addressed to the
  // drawer navigator's own state key (`DrawerView`'s `handleDrawerClose`); a
  // bare `navigation.closeDrawer()` is a no-op here, so the action carries the
  // target the same way the drawer's own item list does.
  const closeDrawer = (): void => {
    navigation.dispatch({ type: 'CLOSE_DRAWER', target: state.key })
  }
  const openSession = (sessionId: string): void => {
    if (archivedSessionIds.has(sessionId)) {
      Alert.alert(message('drawer.archiveDone'), message('drawer.archivedNotOpenable'))
      return
    }
    clearSearch()
    tapFeedback()
    if (sessionId !== currentSessionId) setSwitchingSessionId(sessionId)
    closeDrawer()
    if (connection !== undefined) void selectSession(connection, sessionId)
    if (sessionId !== currentSessionId) router.push({ pathname: '/session/[sessionId]', params: { sessionId } })
  }
  /**
   * Re-syncs everything the drawer can show: the session list, the open
   * session's history and transport caches, and the SSE stream itself. The
   * stream restart matters most — a dropped connection leaves the list frozen
   * with no other way to recover short of restarting the app.
   */
  const syncSessions = async (): Promise<void> => {
    if (syncing) return
    setSyncing(true)
    const startedAt = Date.now()
    useMobileSyncStore.getState().restartStream()
    try {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.sessionList() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.sessionGoal() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.sessionHistory() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.sessionEvents() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.sessionQueue() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.sessionJobs() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.sessionInteractions() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.sessionSubagents() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.subagentHistory() }),
      ])
    } finally {
      // A local refresh answers in tens of milliseconds; without a floor the
      // spinner never paints and the tap reads as ignored.
      const remaining = SYNC_FEEDBACK_MS - (Date.now() - startedAt)
      if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining))
      setSyncing(false)
    }
  }
  const openSettings = (): void => {
    closeDrawer()
    // A section route shares this pathname, so only the bare index replaces the
    // entry; otherwise the drawer's Settings row would leave the section in place.
    if (state.routes[state.index]?.name !== 'settings') router.push('/settings')
    else router.replace('/settings')
  }
  const toggleWorkspace = (workspaceKey: string): void => {
    const currentlyCollapsed = collapsedWorkspaceKeys.has(workspaceKey)
    setGroupExpansion((current) => ({ ...current, [workspaceKey]: currentlyCollapsed }))
  }
  const toggleWorkspaceSessions = (workspaceKey: string): void => {
    const overflowRow = visibleRows.find(
      (row): row is Extract<(typeof visibleRows)[number], { kind: 'overflow' }> =>
        row.kind === 'overflow' && row.workspaceKey === workspaceKey,
    )
    if (!overflowRow) return
    if (overflowRow.expanded) {
      setWatermarks((current) => {
        if (!(workspaceKey in current)) return current
        const next = { ...current }
        delete next[workspaceKey]
        return next
      })
      return
    }
    setWatermarks((current) => {
      const base = Math.max(SESSION_WATERMARK_BASE, baselines.get(workspaceKey) ?? SESSION_WATERMARK_BASE)
      const currentWatermark = current[workspaceKey] ?? base
      return {
        ...current,
        [workspaceKey]:
          overflowRow.hiddenCount <= SESSION_WATERMARK_BASE ? Infinity : currentWatermark + SESSION_WATERMARK_BASE,
      }
    })
  }
  const refreshSessions = async (): Promise<void> => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.sessionList(connection?.gatewayUrl, connection?.deviceId) }),
    ])
  }
  const createSession = async (workspaceId?: string): Promise<void> => {
    try {
      const created = await new MobileApi(requireConnection(connection)).createSession(
        workspaceId === undefined ? {} : { workspaceId },
      )
      if (workspaceId !== undefined) setExpandedWorkspaceId(undefined)
      await refreshSessions()
      openSession(created.sessionId)
    } catch (error) {
      Alert.alert(
        message('drawer.newSessionFailedTitle'),
        error instanceof Error ? error.message : message('common.retry'),
      )
    }
  }
  const addWorkspace = async (path: string): Promise<void> => {
    if (!path.trim()) {
      Alert.alert(message('drawer.addWorkspaceFailed'), message('drawer.addWorkspaceEmpty'))
      return
    }
    setAddingWorkspace(true)
    try {
      await new MobileApi(requireConnection(connection)).createWorkspace(path.trim())
      setAddWorkspaceOpen(false)
      await refreshSessions()
    } catch (error) {
      Alert.alert(
        message('drawer.addWorkspaceFailed'),
        error instanceof Error ? error.message : message('common.retry'),
      )
    } finally {
      setAddingWorkspace(false)
    }
  }
  const forkSession = async (sessionId: string): Promise<void> => {
    try {
      const created = await new MobileApi(requireConnection(connection)).forkSession(sessionId)
      await refreshSessions()
      openSession(created.sessionId)
    } catch (error) {
      Alert.alert(message('drawer.forkFailedTitle'), error instanceof Error ? error.message : message('common.retry'))
    }
  }
  // One export per session at a time: paging a long log and writing the file is
  // slow enough for a second tap to start a duplicate share sheet otherwise.
  const exportingSessions = useRef(new Set<string>())
  const exportSession = async (session: SessionSummary): Promise<void> => {
    if (exportingSessions.current.has(session.sessionId)) return
    exportingSessions.current.add(session.sessionId)
    try {
      const outcome = await shareSessionLog(new MobileApi(requireConnection(connection)), {
        sessionId: session.sessionId,
        title: sessionDisplayTitle(session),
      })
      if (outcome === 'empty') Alert.alert(message('log.emptyTitle'), message('log.emptyBody'))
      if (outcome === 'unsupported') Alert.alert(message('log.unsupportedTitle'), message('log.unsupportedBody'))
    } catch (error) {
      Alert.alert(message('log.failedTitle'), error instanceof Error ? error.message : message('common.retry'))
    } finally {
      exportingSessions.current.delete(session.sessionId)
    }
  }
  const restoring = useRef(new Set<string>())
  const restoreSession = async (sessionId: string): Promise<void> => {
    if (restoring.current.has(sessionId)) return
    restoring.current.add(sessionId)
    try {
      await new MobileApi(requireConnection(connection)).unarchiveSession(sessionId)
      await refreshSessions()
    } catch (error) {
      Alert.alert(message('drawer.restoreFailed'), error instanceof Error ? error.message : message('common.retry'))
    } finally {
      restoring.current.delete(sessionId)
    }
  }
  const archiveSession = async (sessionId: string, stopFirst = false): Promise<void> => {
    try {
      const api = new MobileApi(requireConnection(connection))
      // Archiving leaves running work without a visible owner, so the confirmed path
      // stops it first; the stopped work does not resume when the session is restored.
      if (stopFirst) await api.cancelSession(sessionId).catch(() => undefined)
      await api.archiveSession(sessionId)
      await refreshSessions()
      if (sessionId === currentSessionId) router.replace('/workspace')
      // Archiving is reversible and easy to hit by accident, so the row's own restore
      // path is offered for a few seconds instead of a confirmation dialog.
      showSnackbar(message('drawer.archived'), () => void restoreSession(sessionId))
    } catch (error) {
      Alert.alert(
        message('drawer.archiveFailedTitle'),
        error instanceof Error ? error.message : message('common.retry'),
      )
    }
  }
  const deleteWorkspace = async (workspaceId: string): Promise<void> => {
    try {
      await new MobileApi(requireConnection(connection)).deleteWorkspace(workspaceId)
      await refreshSessions()
      setExpandedWorkspaceId(undefined)
    } catch (error) {
      Alert.alert(
        message('drawer.removeWorkspaceFailedTitle'),
        error instanceof Error ? error.message : message('common.retry'),
      )
    }
  }
  const confirmDeleteWorkspace = (workspaceId: string, title: string): void => {
    setConfirm({ kind: 'deleteWorkspace', title, workspaceId })
  }
  /**
   * Confirms an archive that would also stop work the reader can still lose.
   *
   * The desktop names what its Stop-and-archive path will end; the phone reads the same
   * two rosters before confirming, and a session with nothing running keeps the plain
   * archive plus its undo, which is the reversible path.
   */
  const confirmArchive = async (session: SessionSummary): Promise<void> => {
    if (session.running !== true) {
      setConfirm({ kind: 'archive', session })
      return
    }
    const api = new MobileApi(requireConnection(connection))
    const activity: string[] = [message('drawer.archiveActivityTurn')]
    try {
      const [jobs, subagents] = await Promise.all([
        api.sessionJobs(session.sessionId),
        api.subagents(session.sessionId),
      ])
      const runningJobs = jobs.items.filter((job) => job.status === 'running').length
      if (runningJobs > 0) activity.push(format('drawer.archiveActivityJobs', { count: runningJobs }))
      const runningAgents = subagents.entries.filter(
        (entry) => entry.kind === 'child' && entry.activity === 'running',
      ).length
      if (runningAgents > 0) activity.push(format('drawer.archiveActivitySubagents', { count: runningAgents }))
    } catch {
      // The roster is an explanation, not a prerequisite: an unreadable roster still
      // lets the reader stop and archive the turn it definitely has.
    }
    setConfirm({ kind: 'archive', session, activity })
  }
  const togglePin = async (session: SessionSummary): Promise<void> => {
    const wasPinned = pinnedSessionIds.has(session.sessionId)
    try {
      await new MobileApi(requireConnection(connection)).pinSession(session.sessionId, !wasPinned)
      await refreshSessions()
      showSnackbar(message(wasPinned ? 'drawer.unpinned' : 'drawer.pinned'))
    } catch (error) {
      Alert.alert(
        message(wasPinned ? 'drawer.unpinFailed' : 'drawer.pinFailed'),
        error instanceof Error ? error.message : message('common.retry'),
      )
    }
  }
  const toggleSessionReadState = async (session: SessionSummary): Promise<void> => {
    const markRead = session.completionUnread === true
    try {
      const updated = await new MobileApi(requireConnection(connection)).markSessionRead(session.sessionId, markRead)
      noteReadState([updated])
      tapFeedback()
      await refreshSessions()
    } catch (error) {
      Alert.alert(
        message('drawer.markReadStateFailed'),
        error instanceof Error ? error.message : message('common.retry'),
      )
    }
  }
  const copySessionId = async (session: SessionSummary): Promise<void> => {
    await Clipboard.setStringAsync(session.sessionId)
    tapFeedback()
    showSnackbar(message('drawer.sessionIdCopied'))
  }

  const washOpacity = sidebarWashOpacity[theme.appearance]

  return (
    <View style={styles.drawerFrame}>
      <Svg pointerEvents="none" preserveAspectRatio="none" style={styles.drawerWash} viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id="sidebarWash" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor={theme.colors.sidebarWashTop} stopOpacity={washOpacity.top} />
            <Stop offset="35%" stopColor={theme.colors.sidebarWashTop} stopOpacity={0} />
            <Stop offset="68%" stopColor={theme.colors.sidebarWashBottom} stopOpacity={0} />
            <Stop offset="100%" stopColor={theme.colors.sidebarWashBottom} stopOpacity={washOpacity.bottom} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill="url(#sidebarWash)" />
      </Svg>
      <SafeAreaView edges={['top', 'left', 'bottom']} style={styles.drawerSafe}>
        <NativeKeyboardAvoidingView
          keyboardVerticalOffset={insets.top}
          style={styles.drawerChrome}
          accessibilityElementsHidden={optionsOpen}
          importantForAccessibility={optionsOpen ? 'no-hide-descendants' : 'auto'}
        >
          <SessionDrawerHeader
            activeProfile={activeProfile}
            allowFullAccess={query.data?.allowFullAccess === true}
            connection={connection}
            groupBy={groupBy}
            hostPickerOpen={hostPickerOpen}
            isFetching={query.isFetching}
            manualSyncing={syncing}
            onClearSearch={clearSearch}
            onCloseDrawer={closeDrawer}
            onCreateSession={() => void createSession()}
            onManualSync={() => void syncSessions()}
            onOpenAddWorkspace={() => setAddWorkspaceOpen(true)}
            onOpenHostPicker={() => setHostPickerOpen(true)}
            onOpenSearch={() => {
              setOptionsOpen(false)
              setSearchOpen(true)
            }}
            onOpenSettings={openSettings}
            onSearchChange={setSearch}
            onToggleOptions={() => setOptionsOpen((current) => !current)}
            optionsOpen={optionsOpen}
            profileCount={profiles.length}
            search={search}
            searchOpen={searchOpen}
          />
          <SessionDrawerList
            allSessions={allSessions}
            archivedSessionIds={archivedSessionIds}
            collapsedWorkspaceKeys={collapsedWorkspaceKeys}
            currentSessionId={currentSessionId}
            switchingSessionId={switchingSessionId}
            expandedWorkspaceId={expandedWorkspaceId}
            groupBy={groupBy}
            hasAnyRows={rows.length > 0}
            isListError={query.isError}
            isListFetching={query.isFetching}
            isSearchError={contentSearch.isError}
            onArchive={(session) => void confirmArchive(session)}
            onConfirmDeleteWorkspace={confirmDeleteWorkspace}
            onCopyId={(session) => void copySessionId(session)}
            onCreateSessionInWorkspace={(workspaceId) => void createSession(workspaceId)}
            onExport={(session) => void exportSession(session)}
            onFork={(sessionId) => void forkSession(sessionId)}
            onMoveSession={orderBy === 'manual' ? moveSession : undefined}
            onMoveWorkspace={(workspaceId, direction) => void moveWorkspace(workspaceId, direction)}
            onOpenSearchResult={(result) => {
              const q = search.trim()
              setRevealSessionId(result.session.sessionId)
              if (q.length > 0 && result.snippet) {
                setPendingSearchTarget({
                  sessionId: result.session.sessionId,
                  query: q,
                  snippet: result.snippet,
                })
              }
              openSession(result.session.sessionId)
            }}
            onOpenSession={openSession}
            onRenameSession={(session) => {
              closeDrawer()
              router.push({
                pathname: '/session/[sessionId]/rename',
                params: {
                  sessionId: session.sessionId,
                  title: session.title ?? message('session.untitled'),
                },
              })
            }}
            onRenameWorkspace={(workspaceId, title) => {
              closeDrawer()
              router.push({
                pathname: '/workspace/[workspaceId]/rename',
                params: { workspaceId, title },
              })
            }}
            onRestoreSession={(sessionId) => void restoreSession(sessionId)}
            onToggleExpandWorkspaceActions={(workspaceId) =>
              setExpandedWorkspaceId((current) => (current === workspaceId ? undefined : workspaceId))
            }
            onTogglePin={(session) => void togglePin(session)}
            onToggleUnread={(session) => void toggleSessionReadState(session)}
            onToggleWorkspace={toggleWorkspace}
            onToggleWorkspaceSessions={toggleWorkspaceSessions}
            pinnedSessionIds={pinnedSessionIds}
            runningSubagents={runningSubagents}
            searchActive={searchActive}
            searchHasMore={Boolean(searchResults.hasMore || (remoteCurrent && contentSearch.data?.hasMore))}
            searchItems={searchResults.items}
            searchPending={searchPending}
            visibleRows={visibleRows}
            workspaces={workspaces}
          />
        </NativeKeyboardAvoidingView>
        {optionsOpen ? (
          <DrawerViewMenu
            groupBy={groupBy}
            orderBy={orderBy}
            archivedFilter={archivedFilter}
            onClose={() => setOptionsOpen(false)}
            onGroupPick={(value) => updateView(scope, { groupBy: value })}
            onOrderPick={pickOrder}
            onFilterPick={(value) => updateView(scope, { archivedFilter: value })}
          />
        ) : null}
      </SafeAreaView>
      <SessionDrawerOverlays
        addWorkspaceOpen={addWorkspaceOpen}
        addingWorkspace={addingWorkspace}
        confirm={confirm}
        connection={connection}
        hostPickerOpen={hostPickerOpen}
        onAddWorkspace={(path) => void addWorkspace(path)}
        onArchiveSession={(sessionId, force) => void archiveSession(sessionId, force)}
        onCloseAddWorkspace={() => setAddWorkspaceOpen(false)}
        onCloseConfirm={() => setConfirm(undefined)}
        onCloseHostPicker={() => setHostPickerOpen(false)}
        onDeleteWorkspace={(workspaceId) => void deleteWorkspace(workspaceId)}
        onSwitchProfile={switchProfile}
        profiles={profiles}
      />
    </View>
  )
}

function useDebouncedText(value: string, delayMs: number): string {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs)
    return () => clearTimeout(timer)
  }, [delayMs, value])
  return debounced
}

function currentSessionFromState(state: DrawerContentComponentProps['state']): string | undefined {
  return sessionIdFromRoute(state.routes[state.index])
}

function requireConnection(connection: ReturnType<typeof useConnectionStore.getState>['connection']) {
  if (!connection) throw new Error(message('drawer.connectFirstBody'))
  return connection
}
