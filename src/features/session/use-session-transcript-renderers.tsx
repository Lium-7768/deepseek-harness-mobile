import type { MobileApi } from '@/api/mobile-api'
import { conversationRowKey } from '@/components/conversation-flow'
import { tapFeedback } from '@/components/haptics'
import { parseWorkspaceInlineCodePath } from '@/components/markdown-inline-path'
import { formatQuoteText } from '@/components/markdown-quote'
import type { PreviewFileTarget } from '@/components/native-deliverable-preview-sheet'
import { NativeDeliverablesRow } from '@/components/native-deliverables-row'
import { NativeProcessGroup } from '@/components/native-process-group'
import { NativeTurnGroup } from '@/components/native-turn-group'
import { NativeTurnTriggerRow } from '@/components/native-turn-trigger-row'
import type { NativeConversationRow } from '@/components/session-conversation-logic'
import { MessageRow } from '@/components/session-message-row'
import type { NativeProcessRow } from '@/components/session-process-logic'
import type { NativeTurnMemberRow } from '@/components/session-turn-logic'
import { CONVERSATION_GAP_STYLES, type TranscriptListEntry } from '@/hooks/use-conversation-transcript'
import { t as message } from '@/locale'
import type { SharedEventItem } from '@/shared/dsh-presentation'
import { useComposerDraftStore } from '@/state/composer-drafts'
import { showSnackbar } from '@/state/snackbar'
import { router } from 'expo-router'
import { useCallback, useMemo, useRef } from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'

export function useSessionTranscriptRenderers({
  branchFromMessage,
  client,
  highlightedEntryKey,
  onOpenPreviewFile,
  searchHighlightStyle,
  sessionId,
  settledReasoningPreview,
  sourceItems,
}: {
  readonly branchFromMessage: (seq: number) => void
  readonly client: MobileApi | undefined
  readonly highlightedEntryKey: string | undefined
  readonly onOpenPreviewFile: (file: PreviewFileTarget) => void
  readonly searchHighlightStyle: StyleProp<ViewStyle>
  readonly sessionId: string | undefined
  readonly settledReasoningPreview: boolean
  readonly sourceItems: readonly SharedEventItem[]
}) {
  const eventBySeq = useMemo(
    () =>
      new Map(sourceItems.flatMap((item) => (typeof item.seq === 'number' ? [[item.seq, item.event] as const] : []))),
    [sourceItems],
  )
  const eventBySeqRef = useRef(eventBySeq)
  eventBySeqRef.current = eventBySeq
  const getEvent = useCallback(
    (seq: number | undefined) => (seq === undefined ? undefined : eventBySeqRef.current.get(seq)),
    [],
  )
  const quoteIntoDraft = useCallback(
    (text: string) => {
      if (sessionId === undefined) return
      const quoted = formatQuoteText(text)
      const draft = useComposerDraftStore.getState().drafts[sessionId] ?? ''
      useComposerDraftStore
        .getState()
        .setDraft(sessionId, draft.trim() === '' ? `${quoted}\n\n` : `${quoted}\n\n${draft}`)
      tapFeedback()
      showSnackbar(message('conversation.quoted'))
    },
    [sessionId],
  )
  const renderRow = useCallback(
    (row: NativeConversationRow, closing = false) =>
      row.kind === 'deliverables' ? (
        <NativeDeliverablesRow api={client} files={row.files} sessionId={sessionId} />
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
          api={client}
          compact={row.kind === 'assistant' && !closing}
          event={getEvent(row.sourceSeq)}
          item={row}
          onBranch={branchFromMessage}
          onOpenFile={(filePath) => {
            const parsed = parseWorkspaceInlineCodePath(filePath)
            if (parsed !== undefined) {
              onOpenPreviewFile(
                parsed.line === undefined ? { path: parsed.path } : { path: parsed.path, line: parsed.line },
              )
            } else {
              onOpenPreviewFile({ path: filePath.replace(/:\d+(?::\d+)?$/, '') })
            }
          }}
          onOpenSession={(targetId) =>
            router.push({ pathname: '/session/[sessionId]', params: { sessionId: targetId } })
          }
          onQuote={quoteIntoDraft}
          sessionId={sessionId}
          settledReasoningPreview={settledReasoningPreview}
          showActions
        />
      ),
    [branchFromMessage, client, getEvent, onOpenPreviewFile, quoteIntoDraft, sessionId, settledReasoningPreview],
  )
  const renderGroupRow = useCallback((row: NativeConversationRow) => renderRow(row, false), [renderRow])
  const renderStep = useCallback(
    (row: NativeProcessRow) => <NativeProcessGroup item={row} renderRow={renderGroupRow} />,
    [renderGroupRow],
  )
  const renderTurnMember = useCallback(
    (row: NativeTurnMemberRow) => (row.kind === 'process' ? renderStep(row) : renderRow(row, false)),
    [renderRow, renderStep],
  )
  const renderItem = useCallback(
    ({ item }: { item: TranscriptListEntry }) => {
      const { row, gap, closing } = item
      if (row.kind === 'turn' && row.continuation === true) {
        return <NativeTurnGroup gap={gap} item={row} renderRow={renderTurnMember} />
      }
      const content =
        row.kind === 'turn' ? (
          <NativeTurnGroup item={row} renderRow={renderTurnMember} />
        ) : row.kind === 'process' ? (
          renderStep(row)
        ) : (
          renderRow(row, closing)
        )
      const highlighted = highlightedEntryKey === item.key
      return <View style={[CONVERSATION_GAP_STYLES[gap], highlighted && searchHighlightStyle]}>{content}</View>
    },
    [highlightedEntryKey, renderRow, renderStep, renderTurnMember, searchHighlightStyle],
  )
  const keyExtractor = useCallback((item: TranscriptListEntry) => item.key, [])
  return { keyExtractor, renderItem }
}
