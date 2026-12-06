import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { expect, it, vi } from 'vitest'
import { queryKeys } from '@/api/query-keys'
import { applyMobileStreamEvent, resetGapRefreshThrottle } from '@/sync/query-events'
import { mergeEventItems } from '@/sync/event-items'
import type { MobileStreamEvent, SessionEventsPayload } from '@/types/mobile'

const event = (eventId: string, seq: number): MobileStreamEvent => ({
  contractVersion: 1,
  eventId,
  type: 'session/event',
  sessionId: 's',
  seq,
  payload: { event: { type: 'tool/call' } },
})

it('refetches history on a live sequence gap and merges the missing events into the transcript', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(1_000)
  resetGapRefreshThrottle()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const historyKey = queryKeys.sessionHistory('s')
  const historyItems = [12, 13, 14].map((seq) => ({ seq, event: { type: 'tool/call', seq } }))
  const queryFn = vi.fn().mockResolvedValue({ items: historyItems })
  const observer = new QueryObserver(client, { queryKey: historyKey, queryFn, enabled: true })
  const unsubscribe = observer.subscribe(() => undefined)
  await observer.refetch()
  client.setQueryData<SessionEventsPayload>(queryKeys.sessionEvents('s'), {
    since: 11,
    status: 'running',
    items: [{ seq: 11, event: { type: 'tool/call', seq: 11 } }],
  })

  applyMobileStreamEvent(client, event('1', 15))
  await vi.waitFor(() => expect(queryFn).toHaveBeenCalledTimes(2))

  const history = client.getQueryData<{ items: Array<{ seq: number; event: Record<string, unknown> }> }>(historyKey)
  const live = client.getQueryData<SessionEventsPayload>(queryKeys.sessionEvents('s'))
  expect(mergeEventItems(history?.items ?? [], live?.items ?? []).map((item) => item.seq)).toEqual([11, 12, 13, 14, 15])

  applyMobileStreamEvent(client, event('2', 20))
  expect(client.getQueryState(historyKey)?.isInvalidated).toBe(true)
  unsubscribe()
  client.clear()
  resetGapRefreshThrottle()
  vi.useRealTimers()
})
