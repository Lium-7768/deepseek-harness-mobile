import { readChatPresentationPolicy, type ChatPresentationPolicy } from '@/components/chat-presentation-policy'
import { closingAssistantSequences, conversationFlowGap, conversationRowKey } from '@/components/conversation-flow'
import {
  activeTurnStartedAt,
  projectNativeConversationRows,
  type NativeConversationRow,
} from '@/components/session-conversation-logic'
import { groupProcessRows, type NativeProcessRow } from '@/components/session-process-logic'
import {
  deferredLatestTurn,
  foldCompletedTurns,
  turnSpans,
  type NativeRow,
  type NativeTurnMemberRow,
  type NativeTurnRow,
} from '@/components/session-turn-logic'
import type { SharedEventItem } from '@/shared/dsh-presentation'
import type { MobileSettingsPayload } from '@/types/mobile'
import { useMemo, useRef } from 'react'

/** Flow gaps are one of five measured values; a stable style object per value avoids
 * allocating a new wrapper style on every row render, preserving row memoization. */
export const CONVERSATION_GAP_STYLES: Readonly<Record<number, { paddingTop: number }>> = {
  0: { paddingTop: 0 },
  4: { paddingTop: 4 },
  12: { paddingTop: 12 },
  16: { paddingTop: 16 },
  24: { paddingTop: 24 },
}

export type TranscriptListEntry = {
  key: string
  row: NativeRow
  gap: number
  closing: boolean
}

export interface ConversationTranscript {
  policy: ChatPresentationPolicy
  messages: NativeConversationRow[]
  displayRows: NativeRow[]
  /** Chronological entries with precomputed flow gaps (for upright lists such as subagents). */
  entries: TranscriptListEntry[]
  /** Reversed entries with precomputed flow gaps (for the inverted primary conversation FlatList). */
  invertedEntries: TranscriptListEntry[]
  runningTurnStartedAt: number | undefined
  showRunningDivider: boolean
}

function shallowEqualValue(a: unknown, b: unknown, depth = 0): boolean {
  if (Object.is(a, b)) return true
  if (depth > 3 || a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    for (let index = 0; index < a.length; index += 1) {
      if (!shallowEqualValue(a[index], b[index], depth + 1)) return false
    }
    return true
  }
  const keysA = Object.keys(a)
  const keysB = Object.keys(b)
  if (keysA.length !== keysB.length) return false
  const recordA = a as Record<string, unknown>
  const recordB = b as Record<string, unknown>
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(recordB, key)) return false
    if (!shallowEqualValue(recordA[key], recordB[key], depth + 1)) return false
  }
  return true
}

function sameProcessRow(a: NativeProcessRow, b: NativeProcessRow): boolean {
  if (
    a.activity !== b.activity ||
    a.flat !== b.flat ||
    a.header !== b.header ||
    a.running !== b.running ||
    a.runningDetail !== b.runningDetail ||
    a.rowKey !== b.rowKey ||
    a.sourceSeq !== b.sourceSeq ||
    a.title !== b.title ||
    a.rows.length !== b.rows.length ||
    !shallowEqualValue(a.activities, b.activities)
  ) {
    return false
  }
  for (let index = 0; index < a.rows.length; index += 1) {
    if (!shallowEqualValue(a.rows[index], b.rows[index])) return false
  }
  return true
}

function sameTurnMemberRow(a: NativeTurnMemberRow, b: NativeTurnMemberRow): boolean {
  if (a.kind === 'process' || b.kind === 'process') {
    return a.kind === 'process' && b.kind === 'process' && sameProcessRow(a, b)
  }
  return shallowEqualValue(a, b)
}

function sameTurnRow(a: NativeTurnRow, b: NativeTurnRow): boolean {
  if (
    a.controlKey !== b.controlKey ||
    a.continuation !== b.continuation ||
    a.defaultOpen !== b.defaultOpen ||
    a.durationMs !== b.durationMs ||
    a.failed !== b.failed ||
    a.locked !== b.locked ||
    a.rowKey !== b.rowKey ||
    a.sourceSeq !== b.sourceSeq ||
    a.title !== b.title ||
    a.turn !== b.turn ||
    a.rows.length !== b.rows.length ||
    !shallowEqualValue(a.descendantKeys, b.descendantKeys) ||
    !shallowEqualValue(a.durationParts, b.durationParts)
  ) {
    return false
  }
  for (let index = 0; index < a.rows.length; index += 1) {
    if (!sameTurnMemberRow(a.rows[index]!, b.rows[index]!)) return false
  }
  return true
}

function sameNativeRow(a: NativeRow, b: NativeRow): boolean {
  if (a === b) return true
  if (a.kind !== b.kind) return false
  if (a.kind === 'turn' && b.kind === 'turn') return sameTurnRow(a, b)
  if (a.kind === 'process' && b.kind === 'process') return sameProcessRow(a, b)
  return shallowEqualValue(a, b)
}

/**
 * Reuses previous `TranscriptListEntry` and `NativeRow` object references whenever a keyed
 * historical entry is structurally unchanged, allowing `FlatList` and `React.memo` cells
 * to skip re-rendering settled turns while the live tail streams.
 */
export function stabilizeTranscriptEntries(
  previousByKey: ReadonlyMap<string, TranscriptListEntry>,
  nextEntries: readonly TranscriptListEntry[],
): { entries: TranscriptListEntry[]; cache: Map<string, TranscriptListEntry> } {
  const cache = new Map<string, TranscriptListEntry>()
  const entries = nextEntries.map((entry) => {
    const previous = previousByKey.get(entry.key)
    if (
      previous !== undefined &&
      previous.gap === entry.gap &&
      previous.closing === entry.closing &&
      sameNativeRow(previous.row, entry.row)
    ) {
      cache.set(entry.key, previous)
      return previous
    }
    const stabilized =
      previous !== undefined && sameNativeRow(previous.row, entry.row) ? { ...entry, row: previous.row } : entry
    cache.set(entry.key, stabilized)
    return stabilized
  })
  return { entries, cache }
}

/**
 * Shared transcript projection pipeline used by both the primary session screen and the
 * child subagent screen: reads desktop `ui-chat` display policy, projects durable events,
 * groups steps, folds completed Turns, and precomputes stable list entries with flow gaps.
 */
export function useConversationTranscript(
  sourceItems: readonly SharedEventItem[],
  settings: MobileSettingsPayload | undefined,
): ConversationTranscript {
  const previousEntriesRef = useRef<Map<string, TranscriptListEntry>>(new Map())
  const policy = useMemo(() => readChatPresentationPolicy(settings), [settings])
  const messages = useMemo(() => projectNativeConversationRows(sourceItems), [sourceItems])
  const runningTurnStartedAt = useMemo(() => activeTurnStartedAt(sourceItems), [sourceItems])
  const spans = useMemo(() => turnSpans(sourceItems), [sourceItems])
  const liveTurnStartSeq = useMemo(() => {
    if (runningTurnStartedAt === undefined) return undefined
    return spans.find((span) => span.endSeq === Number.MAX_SAFE_INTEGER)?.startSeq
  }, [runningTurnStartedAt, spans])
  const deferredTurn = useMemo(() => deferredLatestTurn(messages, spans, policy), [messages, policy, spans])
  const stepRows = useMemo(
    () =>
      groupProcessRows(messages, {
        policy,
        running: runningTurnStartedAt !== undefined,
        spans,
        ...(deferredTurn === undefined ? {} : { deferredTurn }),
        ...(liveTurnStartSeq === undefined ? {} : { liveTurnStartSeq }),
      }),
    [deferredTurn, liveTurnStartSeq, messages, policy, runningTurnStartedAt, spans],
  )
  const displayRows = useMemo(() => foldCompletedTurns(stepRows, { policy, spans }), [policy, spans, stepRows])
  const closingBlocks = useMemo(() => closingAssistantSequences(displayRows), [displayRows])
  const entries = useMemo<TranscriptListEntry[]>(() => {
    const raw = displayRows.map((row, index) => ({
      key: conversationRowKey(row, index),
      row,
      gap: conversationFlowGap(row, displayRows[index - 1]),
      closing: row.kind === 'assistant' && row.sourceSeq !== undefined && closingBlocks.has(row.sourceSeq),
    }))
    const stabilized = stabilizeTranscriptEntries(previousEntriesRef.current, raw)
    previousEntriesRef.current = stabilized.cache
    return stabilized.entries
  }, [closingBlocks, displayRows])
  const invertedEntries = useMemo<TranscriptListEntry[]>(() => [...entries].reverse(), [entries])
  const lastDisplayRow = displayRows.at(-1)
  const showRunningDivider =
    lastDisplayRow !== undefined && lastDisplayRow.kind !== 'user' && lastDisplayRow.kind !== 'turn-trigger'
  return {
    policy,
    messages,
    displayRows,
    entries,
    invertedEntries,
    runningTurnStartedAt,
    showRunningDivider,
  }
}
