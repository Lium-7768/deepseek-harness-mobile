import { QueryCache, QueryClient, type Query } from '@tanstack/react-query'
import { MobileApiError } from './mobile-api'
import { RequestCancelledError } from './request'

/** Maximum inactive full-session transcripts retained in JS memory at once. */
export const MAX_CACHED_INACTIVE_SESSIONS = 5
/** Maximum inactive base64 image attachments retained in JS memory at once. */
export const MAX_CACHED_INACTIVE_ATTACHMENTS = 12

const HEAVY_SESSION_PREFIXES = new Set(['session-events', 'session-history', 'session-bootstrap'])
const HEAVY_SUBAGENT_PREFIXES = new Set(['subagent-events', 'subagent-history'])

function heavySessionBucket(query: Query): string | undefined {
  const key = query.queryKey
  if (!Array.isArray(key) || typeof key[0] !== 'string') return undefined
  const head = key[0]
  if (HEAVY_SESSION_PREFIXES.has(head)) {
    // Keep tiny 1-message preview tails untouched; only bound full session payloads.
    if (head === 'session-history' && key[2] === 'tail') return undefined
    return typeof key[1] === 'string' && key[1] !== '' ? `s:${key[1]}` : undefined
  }
  if (HEAVY_SUBAGENT_PREFIXES.has(head)) {
    const parent = typeof key[1] === 'string' ? key[1] : ''
    const child = typeof key[2] === 'string' ? key[2] : ''
    return parent !== '' || child !== '' ? `sub:${parent}:${child}` : undefined
  }
  return undefined
}

function pruneInactiveTranscriptQueries(
  cache: QueryCache,
  maxInactiveSessions: number,
  maxInactiveAttachments: number,
): void {
  const all = cache.getAll()
  const buckets = new Map<string, { lastUpdatedAt: number; queries: Query[] }>()
  const inactiveAttachments: Query[] = []

  for (const query of all) {
    if (query.getObserversCount() > 0) continue
    const key = query.queryKey
    if (Array.isArray(key) && key[0] === 'session-attachment') {
      inactiveAttachments.push(query)
      continue
    }
    const bucketKey = heavySessionBucket(query)
    if (bucketKey === undefined) continue
    const existing = buckets.get(bucketKey)
    const updatedAt = query.state.dataUpdatedAt
    if (existing === undefined) {
      buckets.set(bucketKey, { lastUpdatedAt: updatedAt, queries: [query] })
    } else {
      if (updatedAt > existing.lastUpdatedAt) existing.lastUpdatedAt = updatedAt
      existing.queries.push(query)
    }
  }

  if (buckets.size > maxInactiveSessions) {
    const ordered = [...buckets.values()].sort((a, b) => b.lastUpdatedAt - a.lastUpdatedAt)
    for (const stale of ordered.slice(maxInactiveSessions)) {
      for (const query of stale.queries) cache.remove(query)
    }
  }

  if (inactiveAttachments.length > maxInactiveAttachments) {
    inactiveAttachments.sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)
    for (const stale of inactiveAttachments.slice(maxInactiveAttachments)) {
      cache.remove(stale)
    }
  }
}

/** Native queries refresh on foreground; commands are never automatically retried. */
export function createMobileQueryClient(options?: {
  maxInactiveSessions?: number
  maxInactiveAttachments?: number
}): QueryClient {
  const maxInactiveSessions = options?.maxInactiveSessions ?? MAX_CACHED_INACTIVE_SESSIONS
  const maxInactiveAttachments = options?.maxInactiveAttachments ?? MAX_CACHED_INACTIVE_ATTACHMENTS
  let pruning = false
  const queryCache = new QueryCache()
  queryCache.subscribe((event) => {
    if (pruning) return
    if (event.type === 'observerRemoved' && event.query.getObserversCount() === 0) {
      pruning = true
      try {
        pruneInactiveTranscriptQueries(queryCache, maxInactiveSessions, maxInactiveAttachments)
      } finally {
        pruning = false
      }
    }
  })

  return new QueryClient({
    queryCache,
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        gcTime: 5 * 60_000,
        retry: (failureCount, error) => {
          if (error instanceof RequestCancelledError) return false
          if (error instanceof MobileApiError && !['network', 'desktop-unavailable', 'timeout'].includes(error.kind))
            return false
          return failureCount < 2
        },
      },
      mutations: { retry: false },
    },
  })
}
