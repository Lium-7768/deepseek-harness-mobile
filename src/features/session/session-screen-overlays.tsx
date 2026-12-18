import type { MobileApi } from '@/api/mobile-api'
import { ComposerDockChips, type ComposerDock } from '@/components/composer-dock-chips'
import { NativeDeliverablePreviewSheet, type PreviewFileTarget } from '@/components/native-deliverable-preview-sheet'
import { NativeGoalBar } from '@/components/native-goal-bar'
import { NativeGoalEditor } from '@/components/native-goal-editor'
import { NativeInlineInteractionDock } from '@/components/native-inline-interaction-dock'
import { NativeQueueDock } from '@/components/native-queue-dock'
import { NativeSessionCatalogSheet } from '@/components/native-session-catalog-sheet'
import { NativeSessionOutlineSheet } from '@/components/native-session-outline-sheet'
import { extractTouchedSessionPaths } from '@/components/session-search-logic'
import { NativeTodoDock } from '@/components/native-todo-dock'
import { NativeWorkspaceFilesSheet } from '@/components/native-workspace-files-sheet'
import { makeSessionStyles } from '@/components/session-screen-styles'
import type { TodoItem } from '@/components/todo-logic'
import type { TranscriptListEntry } from '@/hooks/use-conversation-transcript'
import { format, t as message } from '@/locale'
import { useComposerDraftStore } from '@/state/composer-drafts'
import type { QueuedOutboundPrompt } from '@/state/offline-outbox'
import { showSnackbar } from '@/state/snackbar'
import { useThemedStyles } from '@/theme/hooks'
import type {
  MobileGoalRef,
  MobileGoalView,
  MobileJobView,
  MobilePromptContent,
  MobileQueueItem,
  MobileSubagentEntry,
  PendingInteraction,
} from '@/types/mobile'
import { router } from 'expo-router'
import { useMemo } from 'react'
import { Pressable, Text, View } from 'react-native'

export function SessionScreenSheets({
  catalogSheetOpen,
  client,
  createGoalPending,
  goalEditorOpen,
  invertedEntries,
  jobItems,
  onCloseCatalog,
  onCloseGoalEditor,
  onCloseOutline,
  onClosePreview,
  onCloseWorkspaceFiles,
  onCreateGoal,
  onInterruptSubagent,
  onJobsChanged,
  onJumpToEntry,
  onSelectPreviewFile,
  outlineSheetOpen,
  previewTargetFile,
  sessionId,
  subagents,
  workspaceFilesOpen,
}: {
  readonly catalogSheetOpen: boolean
  readonly client: MobileApi | undefined
  readonly createGoalPending: boolean
  readonly goalEditorOpen: boolean
  readonly invertedEntries: readonly TranscriptListEntry[]
  readonly jobItems: readonly MobileJobView[]
  readonly onCloseCatalog: () => void
  readonly onCloseGoalEditor: () => void
  readonly onCloseOutline: () => void
  readonly onClosePreview: () => void
  readonly onCloseWorkspaceFiles: () => void
  readonly onCreateGoal: (objective: string) => Promise<void>
  readonly onInterruptSubagent?: (entry: Extract<MobileSubagentEntry, { kind: 'child' }>) => void
  readonly onJobsChanged?: () => void
  readonly onJumpToEntry: (target: { entryKey: string; invertedIndex: number }) => void
  readonly onSelectPreviewFile: (file: PreviewFileTarget) => void
  readonly outlineSheetOpen: boolean
  readonly previewTargetFile: PreviewFileTarget | undefined
  readonly sessionId: string | undefined
  readonly subagents: readonly MobileSubagentEntry[]
  readonly workspaceFilesOpen: boolean
}): React.JSX.Element {
  const touchedPaths = useMemo(
    () => (workspaceFilesOpen ? extractTouchedSessionPaths(invertedEntries, 10) : []),
    [invertedEntries, workspaceFilesOpen],
  )
  return (
    <>
      <NativeGoalEditor
        open={goalEditorOpen}
        pending={createGoalPending}
        onClose={onCloseGoalEditor}
        onCreate={onCreateGoal}
      />
      <NativeSessionOutlineSheet
        invertedEntries={invertedEntries}
        onClose={onCloseOutline}
        onJump={onJumpToEntry}
        onOpenFile={(path) => onSelectPreviewFile({ path })}
        open={outlineSheetOpen}
      />
      {client !== undefined && sessionId !== undefined ? (
        <NativeWorkspaceFilesSheet
          lookup={(q, sig) => client.withSignal(sig).sessionReferences(sessionId, q)}
          onClose={onCloseWorkspaceFiles}
          onInsertMention={(mention) => {
            const existing = useComposerDraftStore.getState().drafts[sessionId] ?? ''
            const sep = existing.length > 0 && !/\s$/.test(existing) ? ' ' : ''
            useComposerDraftStore.getState().setDraft(sessionId, `${existing}${sep}${mention}`)
          }}
          onPreviewFile={(file) => {
            onCloseWorkspaceFiles()
            onSelectPreviewFile(file)
          }}
          open={workspaceFilesOpen}
          sessionId={sessionId}
          touchedPaths={touchedPaths}
        />
      ) : null}
      {client !== undefined && sessionId !== undefined ? (
        <NativeDeliverablePreviewSheet
          api={client}
          file={previewTargetFile}
          onClose={onClosePreview}
          sessionId={sessionId}
        />
      ) : null}
      <NativeSessionCatalogSheet
        api={client}
        jobs={jobItems}
        sessionId={sessionId}
        onClose={onCloseCatalog}
        onInterruptSubagent={onInterruptSubagent}
        onJobsChanged={onJobsChanged}
        onOpenSubagent={(entry) =>
          router.push({
            pathname: '/session/[sessionId]/subagent',
            params: { sessionId: entry.id, parentSessionId: sessionId, mode: entry.mode },
          })
        }
        open={catalogSheetOpen}
        subagents={subagents}
      />
    </>
  )
}

export function SessionComposerDocks({
  effectiveOpenDock,
  flushSessionOutbox,
  goal,
  goalEditRequest,
  goalPending,
  hasGoalDock,
  hasQueueDock,
  hasTodoDock,
  interactions,
  keyboardOpen = false,
  onClearGoalEditRequest,
  onHoldInteraction,
  onMutateGoal,
  onRespondInteraction,
  onSendOutboxContent,
  onToggleDock,
  onUpdateQueue,
  queueItems,
  queuedCount,
  removeOutboxItem,
  respondingInteraction,
  running,
  sessionId,
  sessionOutbox,
  todos,
}: {
  readonly effectiveOpenDock: ComposerDock | undefined
  readonly flushSessionOutbox: (
    sessionId: string,
    sender: (content: MobilePromptContent) => Promise<unknown>,
  ) => Promise<number>
  readonly goal: MobileGoalView | undefined
  readonly goalEditRequest: number
  readonly goalPending: boolean
  readonly hasGoalDock: boolean
  readonly hasQueueDock: boolean
  readonly hasTodoDock: boolean
  readonly interactions: readonly PendingInteraction[]
  readonly keyboardOpen?: boolean
  readonly onClearGoalEditRequest: () => void
  readonly onMutateGoal: (
    action: 'pause' | 'resume' | 'clear' | 'edit',
    ref: MobileGoalRef,
    objective?: string,
  ) => Promise<void>
  readonly onHoldInteraction?: (rpcId: string) => Promise<boolean>
  readonly onRespondInteraction: (rpcId: string, result: unknown) => void
  readonly onSendOutboxContent: (content: MobilePromptContent) => Promise<unknown>
  readonly onToggleDock: (dock: ComposerDock) => void
  readonly onUpdateQueue: (itemId: string, action: Record<string, unknown>) => Promise<void>
  readonly queueItems: readonly MobileQueueItem[]
  readonly queuedCount: number
  readonly removeOutboxItem: (id: string) => Promise<void>
  readonly respondingInteraction: boolean
  readonly running: boolean
  readonly sessionId: string | undefined
  readonly sessionOutbox: readonly QueuedOutboundPrompt[]
  readonly todos: TodoItem[] | undefined
}): React.JSX.Element {
  const s = useThemedStyles(makeSessionStyles)
  return (
    <View style={s.composerContext}>
      {interactions.length > 0 && sessionId !== undefined ? (
        <NativeInlineInteractionDock
          interactions={interactions}
          keyboardOpen={keyboardOpen}
          onHold={onHoldInteraction}
          onOpenFullScreen={() => router.push({ pathname: '/session/[sessionId]/interactions', params: { sessionId } })}
          onRespond={onRespondInteraction}
          submitting={respondingInteraction}
        />
      ) : null}
      {sessionOutbox.length > 0 && sessionId !== undefined ? (
        <View style={s.offlineOutboxBar}>
          <Text numberOfLines={1} style={s.offlineOutboxText}>
            {format('conversation.offlineOutboxBar', { count: sessionOutbox.length })}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={message('conversation.offlineOutboxRetry')}
            hitSlop={8}
            onPress={() => {
              void flushSessionOutbox(sessionId, onSendOutboxContent).then((n) => {
                if (n > 0) showSnackbar(message('conversation.offlineOutboxSent'))
              })
            }}
          >
            <Text style={s.offlineOutboxRetry}>{message('conversation.offlineOutboxRetry')}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={message('conversation.offlineOutboxDiscard')}
            hitSlop={8}
            onPress={() => {
              for (const item of sessionOutbox) void removeOutboxItem(item.id)
            }}
          >
            <Text style={s.offlineOutboxDiscard}>{message('conversation.offlineOutboxDiscard')}</Text>
          </Pressable>
        </View>
      ) : null}
      {hasTodoDock || hasGoalDock || hasQueueDock ? (
        <>
          <ComposerDockChips
            goal={goal}
            onToggle={onToggleDock}
            open={effectiveOpenDock}
            queued={queuedCount}
            todos={todos}
          />
          {effectiveOpenDock === 'todo' && todos !== undefined ? (
            <NativeTodoDock keyboardOpen={keyboardOpen} sessionId={sessionId} todos={todos} />
          ) : null}
          {effectiveOpenDock === 'goal' && goal !== undefined ? (
            <NativeGoalBar
              goal={goal}
              editRequest={goalEditRequest}
              onEditRequestHandled={onClearGoalEditRequest}
              pending={goalPending}
              onMutate={onMutateGoal}
            />
          ) : null}
          {effectiveOpenDock === 'queue' ? (
            <NativeQueueDock items={queueItems} onUpdate={onUpdateQueue} running={running} />
          ) : null}
        </>
      ) : null}
    </View>
  )
}
