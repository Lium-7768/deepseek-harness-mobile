import { DrawerSearchRow } from '@/components/drawer-search'
import { NativeDrawerAttentionStrip } from '@/components/native-drawer-attention-strip'
import {
  workspaceReorderTarget,
  type DrawerGrouping,
  type DrawerSearchResult,
  type drawerViewRows,
} from '@/components/drawer-view-logic'
import { NativeIcon } from '@/components/native-icon'
import { NativeListRow } from '@/components/native-list'
import { SessionItem, WorkspaceItem } from '@/components/session-drawer-items'
import { drawerIndentStyle, makeSessionDrawerStyles } from '@/components/session-drawer-styles'
import { format, t as message } from '@/locale'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import type { MobileWorkspace, SessionSummary } from '@/types/mobile'
import { useCallback, useMemo } from 'react'
import { FlashList, type ListRenderItemInfo } from '@shopify/flash-list'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'

type DrawerVisibleRow = ReturnType<typeof drawerViewRows>['visibleRows'][number]

type DrawerFlatItem =
  | { readonly listKind: 'search'; readonly key: string; readonly result: DrawerSearchResult }
  | { readonly listKind: 'row'; readonly key: string; readonly row: DrawerVisibleRow }

export interface SessionDrawerListProps {
  readonly allSessions?: readonly SessionSummary[]
  readonly archivedSessionIds: ReadonlySet<string>
  readonly collapsedWorkspaceKeys: ReadonlySet<string>
  readonly currentSessionId: string | undefined
  readonly switchingSessionId?: string | undefined
  readonly expandedWorkspaceId: string | undefined
  readonly groupBy: DrawerGrouping
  readonly hasAnyRows: boolean
  readonly isListError: boolean
  readonly isListFetching: boolean
  readonly isSearchError: boolean
  readonly onArchive: (session: SessionSummary) => void
  readonly onConfirmDeleteWorkspace: (workspaceId: string, title: string) => void
  readonly onCopyId: (session: SessionSummary) => void
  readonly onCreateSessionInWorkspace: (workspaceId: string | undefined) => void
  readonly onExport: (session: SessionSummary) => void
  readonly onFork: (sessionId: string) => void
  readonly onMoveSession: ((sessionId: string, direction: -1 | 1) => void) | undefined
  readonly onMoveWorkspace: (workspaceId: string, direction: -1 | 1) => void
  readonly onOpenSearchResult: (result: DrawerSearchResult) => void
  readonly onOpenSession: (sessionId: string) => void
  readonly onRenameSession: (session: SessionSummary) => void
  readonly onRenameWorkspace: (workspaceId: string, title: string) => void
  readonly onRestoreSession: (sessionId: string) => void
  readonly onToggleExpandWorkspaceActions: (workspaceId: string) => void
  readonly onTogglePin: (session: SessionSummary) => void
  readonly onToggleUnread: (session: SessionSummary) => void
  readonly onToggleWorkspace: (workspaceKey: string) => void
  readonly onToggleWorkspaceSessions: (workspaceKey: string) => void
  readonly pinnedSessionIds: ReadonlySet<string>
  readonly runningSubagents: ReadonlyMap<string, number>
  readonly searchActive: boolean
  readonly searchHasMore: boolean
  readonly searchItems: readonly DrawerSearchResult[]
  readonly searchPending: boolean
  readonly visibleRows: readonly DrawerVisibleRow[]
  readonly workspaces: readonly MobileWorkspace[]
}

export function SessionDrawerList({
  allSessions = [],
  archivedSessionIds,
  collapsedWorkspaceKeys,
  currentSessionId,
  switchingSessionId,
  expandedWorkspaceId,
  groupBy,
  hasAnyRows,
  isListError,
  isListFetching,
  isSearchError,
  onArchive,
  onConfirmDeleteWorkspace,
  onCopyId,
  onCreateSessionInWorkspace,
  onExport,
  onFork,
  onMoveSession,
  onMoveWorkspace,
  onOpenSearchResult,
  onOpenSession,
  onRenameSession,
  onRenameWorkspace,
  onRestoreSession,
  onToggleExpandWorkspaceActions,
  onTogglePin,
  onToggleUnread,
  onToggleWorkspace,
  onToggleWorkspaceSessions,
  pinnedSessionIds,
  runningSubagents,
  searchActive,
  searchHasMore,
  searchItems,
  searchPending,
  visibleRows,
  workspaces,
}: SessionDrawerListProps): React.JSX.Element {
  const theme = useAppTheme()
  const styles = useThemedStyles(makeSessionDrawerStyles)

  const data = useMemo<readonly DrawerFlatItem[]>(() => {
    if (searchActive) {
      return searchItems.map((result) => ({ listKind: 'search', key: `search:${result.session.sessionId}`, result }))
    }
    if (!hasAnyRows) return []
    return visibleRows.map((row) => ({ listKind: 'row', key: row.key, row }))
  }, [hasAnyRows, searchActive, searchItems, visibleRows])

  const keyExtractor = useCallback((item: DrawerFlatItem) => item.key, [])

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<DrawerFlatItem>): React.JSX.Element => {
      if (item.listKind === 'search') {
        const { result } = item
        return (
          <DrawerSearchRow
            result={result}
            selected={result.session.sessionId === currentSessionId}
            onPress={() => onOpenSearchResult(result)}
            onRestore={() => onRestoreSession(result.session.sessionId)}
          />
        )
      }
      const row = item.row
      if (row.kind === 'workspace') {
        return (
          <View style={drawerIndentStyle(row.depth)}>
            <WorkspaceItem
              active={row.workspace !== undefined && row.workspace.sessionIds.includes(currentSessionId ?? '')}
              workspaceKey={row.key}
              label={row.label}
              collapsed={collapsedWorkspaceKeys.has(row.key)}
              onPress={() => onToggleWorkspace(row.key)}
              onLongPress={
                row.workspace === undefined
                  ? undefined
                  : () => onToggleExpandWorkspaceActions(row.workspace!.workspaceId)
              }
            />
            {row.workspace !== undefined && expandedWorkspaceId === row.workspace.workspaceId ? (
              <View accessible accessibilityLabel={message('drawer.workspaceActions')} style={styles.sessionActions}>
                <NativeListRow
                  title={message('drawer.newSessionInWorkspace')}
                  accessibilityRole="button"
                  onPress={() => onCreateSessionInWorkspace(row.workspace?.workspaceId)}
                  right={<NativeIcon name="new-chat-outline" size={18} color={theme.colors.inkMuted} />}
                />
                {workspaceReorderTarget(workspaces, groupBy, row.workspace.workspaceId, -1) !== undefined ? (
                  <NativeListRow
                    title={message('drawer.moveWorkspaceUp')}
                    accessibilityRole="button"
                    onPress={() => onMoveWorkspace(row.workspace?.workspaceId ?? '', -1)}
                    right={<NativeIcon name="chevron-up-outline" size={18} color={theme.colors.inkMuted} />}
                  />
                ) : null}
                {workspaceReorderTarget(workspaces, groupBy, row.workspace.workspaceId, 1) !== undefined ? (
                  <NativeListRow
                    title={message('drawer.moveWorkspaceDown')}
                    accessibilityRole="button"
                    onPress={() => onMoveWorkspace(row.workspace?.workspaceId ?? '', 1)}
                    right={<NativeIcon name="chevron-down-outline" size={18} color={theme.colors.inkMuted} />}
                  />
                ) : null}
                <NativeListRow
                  title={message('drawer.renameWorkspace')}
                  accessibilityRole="button"
                  onPress={() => onRenameWorkspace(row.workspace?.workspaceId ?? '', row.workspace?.title ?? row.label)}
                  right={<NativeIcon name="edit-outline" size={18} color={theme.colors.inkMuted} />}
                />
                <NativeListRow
                  title={message('drawer.removeWorkspace')}
                  description={message('drawer.removeWorkspaceDetail')}
                  accessibilityRole="button"
                  onPress={() =>
                    onConfirmDeleteWorkspace(row.workspace?.workspaceId ?? '', row.workspace?.title ?? row.label)
                  }
                  right={<NativeIcon name="folder-close" size={18} color={theme.colors.danger} />}
                />
              </View>
            ) : null}
          </View>
        )
      }
      if (row.kind === 'overflow') {
        return (
          <Pressable
            android_ripple={{ borderless: false }}
            accessibilityRole="button"
            accessibilityLabel={
              row.expanded ? message('drawer.collapseSession') : format('drawer.expandMore', { count: row.hiddenCount })
            }
            accessibilityState={{ expanded: row.expanded }}
            hitSlop={6}
            onPress={() => onToggleWorkspaceSessions(row.workspaceKey)}
            style={({ pressed }) => [styles.expandButton, drawerIndentStyle(row.depth), pressed && styles.pressed]}
          >
            <Text style={styles.expandText}>
              {row.expanded ? message('drawer.collapse') : format('drawer.expandMore', { count: row.hiddenCount })}
            </Text>
            <NativeIcon
              name={row.expanded ? 'chevron-up-outline' : 'chevron-down-outline'}
              size={18}
              color={theme.colors.inkMuted}
            />
          </Pressable>
        )
      }
      return (
        <View style={drawerIndentStyle(row.depth)}>
          <SessionItem
            archived={archivedSessionIds.has(row.session.sessionId)}
            pinned={pinnedSessionIds.has(row.session.sessionId)}
            onTogglePin={() => onTogglePin(row.session)}
            onToggleUnread={() => onToggleUnread(row.session)}
            onCopyId={() => onCopyId(row.session)}
            subagentsRunning={runningSubagents.get(row.session.sessionId) ?? 0}
            onRestore={() => onRestoreSession(row.session.sessionId)}
            onMoveUp={onMoveSession ? () => onMoveSession(row.session.sessionId, -1) : undefined}
            onMoveDown={onMoveSession ? () => onMoveSession(row.session.sessionId, 1) : undefined}
            onArchive={() => onArchive(row.session)}
            onExport={() => onExport(row.session)}
            onFork={() => onFork(row.session.sessionId)}
            onRename={() => onRenameSession(row.session)}
            session={row.session}
            selected={row.session.sessionId === currentSessionId || row.session.sessionId === switchingSessionId}
            switching={row.session.sessionId === switchingSessionId && row.session.sessionId !== currentSessionId}
            onPress={() => onOpenSession(row.session.sessionId)}
          />
        </View>
      )
    },
    [
      archivedSessionIds,
      collapsedWorkspaceKeys,
      currentSessionId,
      switchingSessionId,
      expandedWorkspaceId,
      groupBy,
      onArchive,
      onConfirmDeleteWorkspace,
      onCopyId,
      onCreateSessionInWorkspace,
      onExport,
      onFork,
      onMoveSession,
      onMoveWorkspace,
      onOpenSearchResult,
      onOpenSession,
      onRenameSession,
      onRenameWorkspace,
      onRestoreSession,
      onToggleExpandWorkspaceActions,
      onTogglePin,
      onToggleUnread,
      onToggleWorkspace,
      onToggleWorkspaceSessions,
      pinnedSessionIds,
      runningSubagents,
      styles.expandButton,
      styles.expandText,
      styles.pressed,
      styles.sessionActions,
      theme.colors.danger,
      theme.colors.inkMuted,
      workspaces,
    ],
  )

  const listEmpty = useMemo(() => {
    if (searchActive) {
      if (searchPending || isSearchError) return null
      return <Text style={styles.emptyState}>{message('drawer.noSearchResults')}</Text>
    }
    if (isListFetching) {
      return <ActivityIndicator color={theme.colors.accent} style={styles.emptyState} />
    }
    return (
      <Text style={styles.emptyState}>
        {isListError ? message('drawer.sessionsLoadFailed') : message('drawer.noSessions')}
      </Text>
    )
  }, [isListError, isListFetching, isSearchError, searchActive, searchPending, styles.emptyState, theme.colors.accent])

  const listFooter = useMemo(() => {
    if (!searchActive) return null
    return (
      <>
        {searchPending ? (
          <View
            accessibilityRole="progressbar"
            accessibilityLabel={message('drawer.searching')}
            style={styles.searchSkeletons}
          >
            {(searchItems.length === 0 ? [0, 1] : [0]).map((index) => (
              <View key={index} style={styles.searchSkeleton}>
                <View style={styles.skeletonLine} />
                <View style={[styles.skeletonLine, styles.skeletonShort]} />
              </View>
            ))}
          </View>
        ) : null}
        {!searchPending && isSearchError ? (
          <Text accessibilityRole="alert" style={styles.searchHint}>
            {message('drawer.searchFailed')}
          </Text>
        ) : null}
        {searchHasMore ? <Text style={styles.searchHint}>{message('drawer.searchTooManyResults')}</Text> : null}
      </>
    )
  }, [
    isSearchError,
    searchActive,
    searchHasMore,
    searchItems.length,
    searchPending,
    styles.searchHint,
    styles.searchSkeleton,
    styles.searchSkeletons,
    styles.skeletonLine,
    styles.skeletonShort,
  ])

  return (
    <FlashList
      contentContainerStyle={styles.drawerContent}
      data={data}
      drawDistance={400}
      getItemType={(item) => (item.listKind === 'search' ? 'search' : item.row.kind)}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      keyExtractor={keyExtractor}
      ListHeaderComponent={
        searchActive || allSessions.length === 0 ? null : (
          <NativeDrawerAttentionStrip
            archivedSessionIds={archivedSessionIds}
            currentSessionId={currentSessionId}
            onOpenSession={onOpenSession}
            runningSubagents={runningSubagents}
            sessions={allSessions}
            workspaces={workspaces}
          />
        )
      }
      ListEmptyComponent={listEmpty}
      ListFooterComponent={listFooter}
      renderItem={renderItem}
      style={styles.drawerScroll}
    />
  )
}
