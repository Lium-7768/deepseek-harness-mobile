import { describe, expect, it, vi } from 'vitest'

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  StyleSheet: { create: (s: unknown) => s, hairlineWidth: 1 },
  View: 'View',
  Text: 'Text',
}))
vi.mock('expo-router', () => ({ useLocalSearchParams: () => ({}) }))
vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
}))

import { QueryClient } from '@tanstack/react-query'
import { queryKeys } from '@/api/query-keys'
import { extractSpillFilePath } from '@/components/spill-path'
import {
  buildPromptOutline,
  findMatchingTranscriptEntry,
  searchTranscriptEntries,
} from '@/components/session-search-logic'
import { configurablePluginGroup, pluginLabel } from '@/components/settings/settings-labels'
import type { TranscriptListEntry } from '@/hooks/use-conversation-transcript'
import { noticeContent } from '@/state/notification-content'
import { useSessionSelectionStore } from '@/state/session-selection'
import { parseMobileStreamEvent } from '@/sync/event-stream'
import { applyMobileStreamEventBatch, resetGapRefreshThrottle } from '@/sync/query-events'
import type { SessionEventsPayload } from '@/types/mobile'

describe('round-2 mobile desktop-parity optimizations', () => {
  it('extracts spill file path from truncated tool output footers', () => {
    const output = [
      'line 1',
      '',
      '(Omitted 84120 bytes. Full formatted result stored at: /tmp/dsh-spill-abc/session-1/out.txt. Use read with offset/limit, or grep this path to search within it.)',
    ].join('\n')
    expect(extractSpillFilePath(output)).toBe('/tmp/dsh-spill-abc/session-1/out.txt')
    expect(extractSpillFilePath('ordinary tool output')).toBeUndefined()
  })

  it('preserves rpcId on SSE stream frames and projects transient session/assistant-stream token chunks', () => {
    resetGapRefreshThrottle()
    const parsed = parseMobileStreamEvent(
      JSON.stringify({
        contractVersion: 1,
        eventId: 'ev-1',
        type: 'approval/requested',
        sessionId: 's1',
        rpcId: 'rpc-42',
        payload: { approvalId: 'ap-1', toolName: 'bash' },
      }),
    )
    expect(parsed?.rpcId).toBe('rpc-42')

    const qc = new QueryClient()
    applyMobileStreamEventBatch(qc, [
      {
        contractVersion: 1,
        eventId: 'ev-2',
        type: 'session/assistant-stream',
        sessionId: 's1',
        payload: { frame: { type: 'start', attemptId: 'att-1', turn: 3, step: 1 } },
      },
      {
        contractVersion: 1,
        eventId: 'ev-3',
        type: 'session/assistant-stream',
        sessionId: 's1',
        payload: {
          frame: { type: 'chunk', attemptId: 'att-1', chunk: { type: 'text-delta', index: 0, text: 'Hello ' } },
        },
      },
      {
        contractVersion: 1,
        eventId: 'ev-4',
        type: 'session/assistant-stream',
        sessionId: 's1',
        payload: {
          frame: { type: 'chunk', attemptId: 'att-1', chunk: { type: 'text-delta', index: 0, text: 'world!' } },
        },
      },
    ])
    const cached = qc.getQueryData<SessionEventsPayload>(queryKeys.sessionEvents('s1'))
    expect(cached?.items).toHaveLength(2)
    expect(cached?.items[0]?.event.type).toBe('assistant/chunk')
    expect(cached?.status).toBe('running')

    // Durable assistant/message clears transient streaming chunks via sessionWindow
    applyMobileStreamEventBatch(qc, [
      {
        contractVersion: 1,
        eventId: 'ev-5',
        type: 'session/event',
        sessionId: 's1',
        seq: 10,
        payload: {
          event: { type: 'assistant/message', time: 1000, data: { turn: 3, step: 1, content: 'Hello world!' } },
        },
      },
    ])
    const settled = qc.getQueryData<SessionEventsPayload>(queryKeys.sessionEvents('s1'))
    expect(settled?.items.some((i) => i.event.type === 'assistant/chunk')).toBe(false)
    expect(settled?.items.some((i) => i.seq === 10)).toBe(true)
  })

  it('attaches dsh-approval category and rpcId metadata when quick-approval info is available', () => {
    const quick = noticeContent('approve', 'sess-9', 'Deploy Task', 'bash', {
      rpcId: 'rpc-99',
      approvalId: 'apr-7',
    })
    expect(quick.categoryIdentifier).toBe('dsh-approval')
    expect(quick.data.rpcId).toBe('rpc-99')
    expect(quick.data.approvalId).toBe('apr-7')

    const fallback = noticeContent('approve', 'sess-9', 'Deploy Task', 'bash')
    expect(fallback.categoryIdentifier).toBe('completion-approve')
    expect(fallback.data.rpcId).toBeUndefined()
  })

  it('builds prompt outlines and locates search hits in inverted transcript entries', () => {
    const chronological: TranscriptListEntry[] = [
      { key: 'u1', gap: 0, closing: false, row: { kind: 'user', text: 'First user prompt', time: 1 } },
      { key: 'a1', gap: 12, closing: true, row: { kind: 'assistant', text: 'Alpha needle response here', time: 2 } },
      { key: 'u2', gap: 12, closing: false, row: { kind: 'user', text: 'Second user prompt', time: 3 } },
    ]
    const inverted = [...chronological].reverse()
    const outline = buildPromptOutline(inverted)
    expect(outline.map((item) => item.preview)).toEqual(['First user prompt', 'Second user prompt'])
    expect(outline[0]?.invertedIndex).toBe(2)
    expect(outline[1]?.invertedIndex).toBe(0)

    const matches = searchTranscriptEntries(inverted, 'needle')
    expect(matches).toHaveLength(1)
    expect(matches[0]?.entryKey).toBe('a1')
    expect(matches[0]?.invertedIndex).toBe(1)

    const hit = findMatchingTranscriptEntry(inverted, 'needle', '…Alpha needle response…')
    expect(hit).toEqual({ entryKey: 'a1', invertedIndex: 1 })
  })

  it('stores and consumes pending search targets and maps configurable desktop plugin groups', () => {
    const store = useSessionSelectionStore.getState()
    store.setPendingSearchTarget({ sessionId: 's-target', query: 'foo', snippet: 'foo bar' })
    expect(store.consumePendingSearchTarget('other')).toBeUndefined()
    expect(store.consumePendingSearchTarget('s-target')).toEqual({
      sessionId: 's-target',
      query: 'foo',
      snippet: 'foo bar',
    })
    expect(store.consumePendingSearchTarget('s-target')).toBeUndefined()

    expect(configurablePluginGroup('agent-loop')).toBe('agent-loop')
    expect(configurablePluginGroup('bash-sandbox')).toBe('shell')
    expect(configurablePluginGroup('subagent')).toBe('subagent')
    expect(configurablePluginGroup('web')).toBe('web')
    expect(pluginLabel('subagent')).toBe('子智能体')
  })
})
