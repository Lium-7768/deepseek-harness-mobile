import { QueryObserver } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { createMobileQueryClient } from '@/api/query-client'
import { queryKeys } from '@/api/query-keys'
import { startMobileSync } from '@/sync/runtime'

describe('QueryClient inactive session transcript and attachment memory bounds', () => {
  it('evicts oldest inactive session transcripts while keeping active and recent sessions intact', () => {
    const client = createMobileQueryClient({ maxInactiveSessions: 3, maxInactiveAttachments: 2 })

    // Keep s-active mounted with a live observer.
    const activeKey = queryKeys.sessionEvents('s-active')
    client.setQueryData(activeKey, { items: [], since: 1 })
    const activeObserver = new QueryObserver(client, { queryKey: activeKey, enabled: false })
    const unsubscribeActive = activeObserver.subscribe(() => {})

    // Populate 5 inactive sessions with advancing timestamps.
    for (let i = 1; i <= 5; i += 1) {
      const id = `s-${i}`
      client.setQueryData(queryKeys.sessionEvents(id), { items: [{ seq: i }], since: i }, { updatedAt: 1000 + i })
      client.setQueryData(queryKeys.sessionHistory(id), { items: [] }, { updatedAt: 1000 + i })
      // Tiny 1-message preview tails must never be evicted by full-transcript bounds.
      client.setQueryData(queryKeys.sessionHistoryTail(id, 1), { items: [] }, { updatedAt: 1000 + i })
    }

    // Populate 4 inactive image attachments.
    for (let i = 1; i <= 4; i += 1) {
      client.setQueryData(queryKeys.sessionAttachment('s-5', `att-${i}`), { data: 'abc' }, { updatedAt: 2000 + i })
    }

    // Trigger observer removal on s-5 (simulating navigating away from s-5).
    const tempObserver = new QueryObserver(client, { queryKey: queryKeys.sessionEvents('s-5'), enabled: false })
    const unsubTemp = tempObserver.subscribe(() => {})
    unsubTemp()

    // Active session stays cached.
    expect(client.getQueryData(activeKey)).toBeDefined()
    // Oldest 2 inactive sessions (s-1, s-2) were evicted.
    expect(client.getQueryData(queryKeys.sessionEvents('s-1'))).toBeUndefined()
    expect(client.getQueryData(queryKeys.sessionHistory('s-1'))).toBeUndefined()
    expect(client.getQueryData(queryKeys.sessionEvents('s-2'))).toBeUndefined()
    // Most recent 3 inactive sessions (s-3, s-4, s-5) remain cached.
    expect(client.getQueryData(queryKeys.sessionEvents('s-3'))).toBeDefined()
    expect(client.getQueryData(queryKeys.sessionEvents('s-4'))).toBeDefined()
    expect(client.getQueryData(queryKeys.sessionEvents('s-5'))).toBeDefined()
    // 1-message preview tails remain untouched.
    expect(client.getQueryData(queryKeys.sessionHistoryTail('s-1', 1))).toBeDefined()

    // Oldest 2 attachments evicted; newest 2 retained.
    expect(client.getQueryData(queryKeys.sessionAttachment('s-5', 'att-1'))).toBeUndefined()
    expect(client.getQueryData(queryKeys.sessionAttachment('s-5', 'att-2'))).toBeUndefined()
    expect(client.getQueryData(queryKeys.sessionAttachment('s-5', 'att-3'))).toBeDefined()
    expect(client.getQueryData(queryKeys.sessionAttachment('s-5', 'att-4'))).toBeDefined()

    unsubscribeActive()
  })

  it('refuses to open SSE over cleartext public http and invokes onUnauthorized without leaking bearer token', () => {
    const client = createMobileQueryClient()
    const fetchStream = vi.fn()
    const onUnauthorized = vi.fn()
    const setStatus = vi.fn()

    const stop = startMobileSync({
      connection: { gatewayUrl: 'http://evil.example.com', deviceId: 'd1', accessToken: 'secret-tok' },
      queryClient: client,
      fetchStream,
      setStatus,
      markEvent: () => {},
      onUnauthorized,
    })

    expect(fetchStream).not.toHaveBeenCalled()
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
    stop()
  })
})
