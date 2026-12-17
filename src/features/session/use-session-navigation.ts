import type { MobileApi } from '@/api/mobile-api'
import { doneFeedback } from '@/components/haptics'
import type { HeaderMenuRow } from '@/components/session-header-actions'
import { findMatchingTranscriptEntry } from '@/components/session-search-logic'
import { copySessionLogMarkdown, shareSessionLog } from '@/export/session-log-share'
import type { TranscriptListEntry } from '@/hooks/use-conversation-transcript'
import { t as message } from '@/locale'
import { noteSessionRead } from '@/state/completion-notices'
import { useSessionSelectionStore } from '@/state/session-selection'
import { showSnackbar } from '@/state/snackbar'
import { router } from 'expo-router'
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import type { FlatList } from 'react-native'
import { shouldMarkSessionRead, type SessionReadSnapshot } from './session-read-logic'

export function usePendingSearchJump({
  exhaustedOlderHistory,
  hasMoreHistory,
  historyPending,
  invertedEntries,
  listRef,
  loadOlderMutateAsync,
  loadOlderPending,
  sessionId,
}: {
  readonly exhaustedOlderHistory: RefObject<boolean>
  readonly hasMoreHistory: boolean
  readonly historyPending: boolean
  readonly invertedEntries: readonly TranscriptListEntry[]
  readonly listRef: RefObject<FlatList<TranscriptListEntry> | null>
  readonly loadOlderMutateAsync: (vars: { manual: boolean; sessionId: string | undefined }) => Promise<unknown>
  readonly loadOlderPending: boolean
  readonly sessionId: string | undefined
}) {
  const [highlightedEntryKey, setHighlightedEntryKey] = useState<string | undefined>(undefined)
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== undefined) clearTimeout(highlightTimerRef.current)
    }
  }, [])

  const jumpToTranscriptEntry = useCallback(
    (target: { entryKey: string; invertedIndex: number }) => {
      setHighlightedEntryKey(target.entryKey)
      if (highlightTimerRef.current !== undefined) clearTimeout(highlightTimerRef.current)
      highlightTimerRef.current = setTimeout(() => {
        setHighlightedEntryKey(undefined)
      }, 2_600)
      requestAnimationFrame(() => {
        try {
          listRef.current?.scrollToIndex({
            animated: true,
            index: target.invertedIndex,
            viewPosition: 0.5,
          })
        } catch {
          // Fallback handled by onScrollToIndexFailed
        }
      })
    },
    [listRef],
  )

  const pendingSearchTarget = useSessionSelectionStore((state) => state.pendingSearchTarget)
  const consumePendingSearchTarget = useSessionSelectionStore((state) => state.consumePendingSearchTarget)
  const searchLoadAttemptsRef = useRef(0)
  useEffect(() => {
    searchLoadAttemptsRef.current = 0
  }, [pendingSearchTarget])

  useEffect(() => {
    if (!pendingSearchTarget || pendingSearchTarget.sessionId !== sessionId) return
    if (historyPending || invertedEntries.length === 0) return
    const hit = findMatchingTranscriptEntry(invertedEntries, pendingSearchTarget.query, pendingSearchTarget.snippet)
    if (hit !== undefined) {
      consumePendingSearchTarget(sessionId)
      jumpToTranscriptEntry(hit)
      return
    }
    if (hasMoreHistory && !loadOlderPending && !exhaustedOlderHistory.current && searchLoadAttemptsRef.current < 4) {
      searchLoadAttemptsRef.current += 1
      void loadOlderMutateAsync({ manual: false, sessionId }).catch(() => {
        consumePendingSearchTarget(sessionId)
      })
      return
    }
    consumePendingSearchTarget(sessionId)
  }, [
    consumePendingSearchTarget,
    exhaustedOlderHistory,
    hasMoreHistory,
    historyPending,
    invertedEntries,
    jumpToTranscriptEntry,
    loadOlderMutateAsync,
    loadOlderPending,
    pendingSearchTarget,
    sessionId,
  ])

  return { highlightedEntryKey, jumpToTranscriptEntry }
}

export function buildSessionHeaderMenu({
  client,
  exportingLog,
  headerCounts,
  onOpenCatalog,
  onOpenFind,
  onOpenOutline,
  onOpenWorkspaceFiles,
  sessionId,
  sessionTitle,
}: {
  readonly client: MobileApi | undefined
  readonly exportingLog: { current: boolean }
  readonly headerCounts: { readonly jobs: number; readonly subagents: number }
  readonly onOpenCatalog: () => void
  readonly onOpenFind?: () => void
  readonly onOpenOutline: () => void
  readonly onOpenWorkspaceFiles: () => void
  readonly sessionId: string | undefined
  readonly sessionTitle: string
}): HeaderMenuRow[] {
  return [
    ...(onOpenFind !== undefined
      ? [
          {
            icon: 'search-outline' as const,
            label: message('conversation.findInSession'),
            onSelect: onOpenFind,
            value: 'find',
          },
        ]
      : []),
    {
      icon: 'flat-list-outline',
      label: message('conversation.outlineTitle'),
      onSelect: onOpenOutline,
      value: 'outline',
    },
    ...(client !== undefined && sessionId !== undefined
      ? [
          {
            icon: 'folder-open-outline' as const,
            label: message('conversation.workspaceFilesMenu'),
            onSelect: onOpenWorkspaceFiles,
            value: 'workspace-files',
          },
        ]
      : []),
    ...(headerCounts.subagents > 0 || headerCounts.jobs > 0
      ? [
          {
            icon: 'users-outline' as const,
            label: headerCounts.subagents > 0 ? message('activity.subagents') : message('conversation.jobsTitle'),
            onSelect: onOpenCatalog,
            value: 'catalog',
          },
        ]
      : []),
    {
      icon: 'edit-outline',
      label: message('conversation.sessionMenuRename'),
      onSelect: () => {
        if (sessionId === undefined) return
        router.push({
          pathname: '/session/[sessionId]/rename',
          params: { sessionId, title: sessionTitle },
        })
      },
      value: 'rename',
    },
    {
      icon: 'copy-outline',
      label: message('conversation.sessionMenuCopyMarkdown'),
      onSelect: () => {
        if (client === undefined || sessionId === undefined || exportingLog.current) return
        exportingLog.current = true
        void copySessionLogMarkdown(client, { sessionId, title: sessionTitle })
          .then((outcome) => {
            if (outcome === 'empty') showSnackbar(message('log.emptyBody'))
            else showSnackbar(message('conversation.sessionMarkdownCopied'))
          })
          .catch(() => showSnackbar(message('markdown.copyFailed')))
          .finally(() => {
            exportingLog.current = false
          })
      },
      value: 'copy-markdown',
    },
    {
      icon: 'archive-outline',
      label: message('conversation.sessionMenuShare'),
      onSelect: () => {
        if (client === undefined || sessionId === undefined || exportingLog.current) return
        exportingLog.current = true
        void shareSessionLog(client, { sessionId, title: sessionTitle })
          .then((outcome) => {
            if (outcome === 'empty') showSnackbar(message('log.emptyBody'))
            else if (outcome === 'unsupported') showSnackbar(message('conversation.shareUnsupported'))
          })
          .catch(() => showSnackbar(message('conversation.shareFailed')))
          .finally(() => {
            exportingLog.current = false
          })
      },
      value: 'share',
    },
  ]
}

export function useSessionReadAndCompletionEffects({
  client,
  rowCount,
  running,
  sessionId,
}: {
  readonly client: MobileApi | undefined
  readonly rowCount: number
  readonly running: boolean
  readonly sessionId: string | undefined
}): void {
  const lastRun = useRef<{ running: boolean; sessionId: string | undefined } | undefined>(undefined)
  useEffect(() => {
    const previous = lastRun.current
    lastRun.current = { running, sessionId }
    if (previous === undefined || previous.sessionId !== sessionId) return
    if (previous.running && !running) doneFeedback()
  }, [running, sessionId])

  const lastReadSnapshot = useRef<SessionReadSnapshot | undefined>(undefined)
  useEffect(() => {
    if (sessionId === undefined) {
      lastReadSnapshot.current = undefined
      return
    }
    const next: SessionReadSnapshot = { client, rowCount, running, sessionId }
    const shouldMark = shouldMarkSessionRead(lastReadSnapshot.current, next)
    lastReadSnapshot.current = next
    if (!shouldMark) return
    noteSessionRead(sessionId)
    void client?.markSessionRead(sessionId).catch(() => undefined)
  }, [client, rowCount, running, sessionId])
}
