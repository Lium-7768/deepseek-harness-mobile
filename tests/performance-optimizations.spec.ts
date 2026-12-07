import { MobileApi } from '@/api/mobile-api'
import { queryKeys } from '@/api/query-keys'
import { highlightCode, resetHighlightCache } from '@/components/code-highlighting'
import { parseBlocks } from '@/components/markdown-blocks'
import { hydrateSessionBootstrap } from '@/features/session/session-bootstrap'
import { stabilizeTranscriptEntries, type TranscriptListEntry } from '@/hooks/use-conversation-transcript'
import {
  clearCachedSessionList,
  hydrateCachedSessionList,
  persistCachedSessionList,
  type SessionListStorage,
} from '@/state/session-list-cache'
import { startMobileSync, STREAM_EVENT_BATCH_MS } from '@/sync/runtime'
import type { MobileConnection, SessionEventsPayload, SessionListPayload } from '@/types/mobile'
import { QueryClient } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'

const connection: MobileConnection = {
  gatewayUrl: 'https://desktop.test',
  deviceId: 'device-1',
  accessToken: 'token-1',
}

function createMemoryStorage(): SessionListStorage {
  const map = new Map<string, string>()
  return {
    async getItem(key) {
      return map.get(key) ?? null
    },
    async setItem(key, value) {
      map.set(key, value)
    },
    async removeItem(key) {
      map.delete(key)
    },
  }
}

describe('mobile performance optimizations', () => {
  let stopSync: (() => void) | undefined

  afterEach(() => {
    stopSync?.()
    stopSync = undefined
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('seeds all per-session React Query slices from one bootstrap round-trip and falls back on 404', async () => {
    const queryClient = new QueryClient()
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          contractVersion: 1,
          data: {
            history: {
              hasMore: false,
              items: [{ seq: 7, event: { type: 'assistant/message', data: { text: 'Hello' } } }],
            },
            events: { since: 7, status: 'running' },
            interactions: { items: [] },
            queue: { items: [{ id: 'q-1', text: 'Next' }] },
            jobs: { items: [] },
            subagents: { entries: [], parentAvailable: true },
            models: {
              current: { provider: 'deepseek', model: 'deepseek-reasoner' },
              routable: ['deepseek'],
              groups: [],
              failures: [],
            },
            goal: { goal: { id: 'g-1', revision: 1, objective: 'Fast load', phase: 'active' } },
          },
        }),
        { status: 200 },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    const api = new MobileApi(connection)
    const scope = { gatewayUrl: connection.gatewayUrl, deviceId: connection.deviceId }

    const seeded = await hydrateSessionBootstrap(queryClient, api, scope, 'session-1')
    expect(seeded).toEqual({ bootstrapped: true })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(queryClient.getQueryData(queryKeys.sessionHistory('session-1'))).toMatchObject({
      hasMore: false,
      items: [{ seq: 7, event: { type: 'assistant/message' } }],
    })
    expect(queryClient.getQueryData(queryKeys.sessionEvents('session-1'))).toMatchObject({
      since: 7,
      status: 'running',
    })
    expect(queryClient.getQueryData(queryKeys.sessionQueue('session-1'))).toEqual({
      items: [{ id: 'q-1', text: 'Next' }],
    })
    expect(
      queryClient.getQueryData(queryKeys.sessionModels(scope.gatewayUrl, scope.deviceId, 'session-1')),
    ).toMatchObject({
      current: { provider: 'deepseek', model: 'deepseek-reasoner' },
    })
    expect(queryClient.getQueryData(queryKeys.sessionGoal('session-1'))).toEqual({
      goal: { id: 'g-1', revision: 1, objective: 'Fast load', phase: 'active' },
    })

    // Older gateway without /bootstrap returns 404 -> falls back without throwing.
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: 'not-found', message: 'Not found' } }), { status: 404 }),
    )
    const fallback = await hydrateSessionBootstrap(queryClient, api, scope, 'session-legacy')
    expect(fallback).toEqual({ bootstrapped: false })
  })

  it('coalesces high-frequency SSE session/event chunks into 24ms batches and subscribes foreground idle sessions', async () => {
    vi.useFakeTimers()
    const encoder = new TextEncoder()
    const queryClient = new QueryClient()
    const subscribedSessions: string[] = []
    let activeSessionListener: ((id: string | undefined) => void) | undefined
    let streamController: ReadableStreamDefaultController<Uint8Array> | undefined

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: string) => {
        if (input.endsWith('/v1/sessions/running')) {
          return new Response(JSON.stringify({ contractVersion: 1, data: { sessionIds: [] } }), { status: 200 })
        }
        const subMatch = input.match(/\/v1\/sessions\/([^/]+)\/subscriptions$/)
        if (subMatch !== null) {
          const id = decodeURIComponent(subMatch[1]!)
          subscribedSessions.push(id)
          return new Response(
            JSON.stringify({
              contractVersion: 1,
              data: {
                subscriptionId: `sub-${id}`,
                activationToken: 'tok',
                snapshotSeq: 1,
                snapshot: {
                  status: 'idle',
                  items: [],
                  queue: { items: [] },
                  jobs: { items: [] },
                  interactions: [],
                },
              },
            }),
            { status: 200 },
          )
        }
        if (input.includes('/activate')) {
          return new Response(JSON.stringify({ contractVersion: 1, data: { activated: true } }), { status: 200 })
        }
        throw new Error(`Unexpected fetch ${input}`)
      }),
    )

    let eventCacheUpdates = 0
    queryClient.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' && event.query.queryKey[0] === 'session-events') {
        eventCacheUpdates += 1
      }
    })

    const fetchStream = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      body: new ReadableStream<Uint8Array>({
        start(controller) {
          streamController = controller
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ contractVersion: 1, eventId: 'ready-1', type: 'gateway/ready', payload: {} })}\n\n`,
            ),
          )
        },
      }),
    })

    stopSync = startMobileSync({
      connection,
      queryClient,
      fetchStream,
      setStatus: vi.fn(),
      markEvent: vi.fn(),
      onUnauthorized: vi.fn(),
      getActiveSessionId: () => 'foreground-idle',
      subscribeActiveSession: (listener) => {
        activeSessionListener = listener
        return () => {
          activeSessionListener = undefined
        }
      },
    })

    await vi.advanceTimersByTimeAsync(0)
    expect(subscribedSessions).toEqual(['foreground-idle'])

    // Switching foreground conversation immediately subscribes the new session too.
    activeSessionListener?.('foreground-next')
    await vi.advanceTimersByTimeAsync(0)
    expect(subscribedSessions).toEqual(['foreground-idle', 'foreground-next'])

    // Three rapid llm/stream-chunk deltas coalesce into a single cache commit after 24ms.
    eventCacheUpdates = 0
    for (const seq of [2, 3, 4]) {
      streamController!.enqueue(
        encoder.encode(
          `data: ${JSON.stringify({
            contractVersion: 1,
            eventId: `ev-${seq}`,
            type: 'session/event',
            sessionId: 'foreground-idle',
            seq,
            payload: { event: { seq, type: 'llm/stream-chunk', data: { text: `chunk-${seq}` } } },
          })}\n\n`,
        ),
      )
    }
    await vi.advanceTimersByTimeAsync(0)
    expect(eventCacheUpdates).toBe(0)

    await vi.advanceTimersByTimeAsync(STREAM_EVENT_BATCH_MS)
    expect(eventCacheUpdates).toBe(1)
    const afterBatch = queryClient.getQueryData<SessionEventsPayload>(queryKeys.sessionEvents('foreground-idle'))
    expect(afterBatch?.items).toHaveLength(3)
    expect(afterBatch?.since).toBe(4)
  })

  it('preserves exact object references on settled historical transcript entries while streaming tail updates', () => {
    const firstPass: TranscriptListEntry[] = [
      {
        key: 'user:1',
        row: { kind: 'user', text: 'First prompt', sourceSeq: 1 },
        gap: 0,
        closing: false,
      },
      {
        key: 'turn:1',
        row: {
          kind: 'turn',
          rowKey: 'turn:1',
          title: 'Ran 2 commands',
          failed: false,
          locked: false,
          rows: [
            {
              kind: 'process',
              rowKey: 'proc:1',
              activity: 'commands',
              activities: ['commands'],
              running: false,
              title: 'Ran 2 commands',
              rows: [{ kind: 'tool', state: 'completed', toolName: 'bash', summary: 'ls' }],
            },
          ],
        },
        gap: 16,
        closing: false,
      },
      {
        key: 'assistant:live',
        row: { kind: 'assistant', rowKey: 'step:2:assistant', text: 'Streaming...', sourceSeq: 5 },
        gap: 12,
        closing: true,
      },
    ]
    const seeded = stabilizeTranscriptEntries(new Map(), firstPass)

    const secondPass: TranscriptListEntry[] = [
      {
        key: 'user:1',
        row: { kind: 'user', text: 'First prompt', sourceSeq: 1 },
        gap: 0,
        closing: false,
      },
      {
        key: 'turn:1',
        row: {
          kind: 'turn',
          rowKey: 'turn:1',
          title: 'Ran 2 commands',
          failed: false,
          locked: false,
          rows: [
            {
              kind: 'process',
              rowKey: 'proc:1',
              activity: 'commands',
              activities: ['commands'],
              running: false,
              title: 'Ran 2 commands',
              rows: [{ kind: 'tool', state: 'completed', toolName: 'bash', summary: 'ls' }],
            },
          ],
        },
        gap: 16,
        closing: false,
      },
      {
        key: 'assistant:live',
        row: { kind: 'assistant', rowKey: 'step:2:assistant', text: 'Streaming... more tokens', sourceSeq: 5 },
        gap: 12,
        closing: true,
      },
    ]
    const next = stabilizeTranscriptEntries(seeded.cache, secondPass)
    expect(next.entries[0]).toBe(seeded.entries[0])
    expect(next.entries[1]).toBe(seeded.entries[1])
    expect(next.entries[2]).not.toBe(seeded.entries[2])
    expect((next.entries[2]?.row as { text: string }).text).toBe('Streaming... more tokens')
  })

  it('caches syntax highlighting tokens in LRU and marks only unclosed streaming code fences', () => {
    resetHighlightCache()
    const first = highlightCode('const answer: number = 42', 'ts')
    const second = highlightCode('const answer: number = 42', 'typescript')
    expect(second).toBe(first)

    const unclosed = parseBlocks('```ts\nconst x = 1')
    expect(unclosed).toEqual([{ kind: 'code', language: 'ts', text: 'const x = 1', unclosed: true }])

    const closed = parseBlocks('```ts\nconst x = 1\n```')
    expect(closed).toEqual([{ kind: 'code', language: 'ts', text: 'const x = 1' }])
    expect('unclosed' in closed[0]!).toBe(false)
  })

  it('hydrates, sanitizes, and clears cold-start sessionList snapshots without overwriting live network data', async () => {
    const storage = createMemoryStorage()
    const payload: SessionListPayload = {
      items: [
        {
          sessionId: 's-1',
          title: 'Mobile Perf',
          updatedAt: 123,
          projections: { values: { huge: 'strip-me' } },
        },
      ],
      archivedSessionIds: [],
      workspaces: [{ workspaceId: 'ws-1', title: 'DSH', path: '/repo', sessionIds: ['s-1'] }],
    }

    await persistCachedSessionList(connection, payload, storage)

    const coldClient = new QueryClient()
    const hydrated = await hydrateCachedSessionList(coldClient, connection, storage)
    expect(hydrated).toBe(true)
    const cachedData = coldClient.getQueryData<SessionListPayload>(
      queryKeys.sessionList(connection.gatewayUrl, connection.deviceId),
    )
    expect(cachedData?.items[0]).toEqual({ sessionId: 's-1', title: 'Mobile Perf', updatedAt: 123 })
    expect(
      coldClient.getQueryState(queryKeys.sessionList(connection.gatewayUrl, connection.deviceId))?.dataUpdatedAt,
    ).toBe(0)

    // Never overwrites live data already present in QueryClient.
    const warmClient = new QueryClient()
    warmClient.setQueryData(queryKeys.sessionList(connection.gatewayUrl, connection.deviceId), {
      items: [{ sessionId: 'live', title: 'Live' }],
    })
    expect(await hydrateCachedSessionList(warmClient, connection, storage)).toBe(false)

    await clearCachedSessionList(connection, storage)
    const clearedClient = new QueryClient()
    expect(await hydrateCachedSessionList(clearedClient, connection, storage)).toBe(false)
  })
})
