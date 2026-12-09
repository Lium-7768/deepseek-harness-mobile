import { queryKeys } from '@/api/query-keys'
import { mobileConnectionScope } from '@/state/connection-scope'
import type { SessionListStorage } from '@/state/session-list-cache'
import type { MobileConnection, SessionHistoryPayload } from '@/types/mobile'
import type { QueryClient } from '@tanstack/react-query'

const TRANSCRIPT_CACHE_PREFIX = 'dsh.transcript.v1:'
const TRANSCRIPT_LRU_PREFIX = 'dsh.transcript-lru.v1:'
/** Keep the 20 most recently viewed sessions cached on disk. */
const MAX_CACHED_SESSIONS = 20
/** Cap persisted events per session so storage I/O stays instant on cold start. */
const MAX_EVENTS_PER_SESSION = 160

interface StoredTranscriptEnvelope {
  version: 1
  cachedAt: number
  payload: SessionHistoryPayload
}

async function defaultStorage(): Promise<SessionListStorage | undefined> {
  try {
    const loaded = await import('@react-native-async-storage/async-storage')
    return loaded.default as SessionListStorage
  } catch {
    return undefined
  }
}

export function sessionTranscriptCacheKey(
  connection: MobileConnection | undefined,
  sessionId: string | undefined,
): string | undefined {
  const scope = mobileConnectionScope(connection)
  if (scope === undefined || sessionId === undefined || sessionId === '') return undefined
  return `${TRANSCRIPT_CACHE_PREFIX}${scope}:${sessionId}`
}

function lruKey(connection: MobileConnection | undefined): string | undefined {
  const scope = mobileConnectionScope(connection)
  return scope === undefined ? undefined : `${TRANSCRIPT_LRU_PREFIX}${scope}`
}

function sanitizeHistoryPayload(payload: SessionHistoryPayload): SessionHistoryPayload {
  const items =
    payload.items.length > MAX_EVENTS_PER_SESSION ? payload.items.slice(-MAX_EVENTS_PER_SESSION) : payload.items
  return {
    ...payload,
    delta: false,
    items,
    hasMore: Boolean(payload.hasMore || payload.items.length > MAX_EVENTS_PER_SESSION),
  }
}

export async function hydrateCachedSessionTranscript(
  queryClient: QueryClient,
  connection: MobileConnection | undefined,
  sessionId: string | undefined,
  storageOverride?: SessionListStorage,
): Promise<boolean> {
  const key = sessionTranscriptCacheKey(connection, sessionId)
  if (key === undefined || sessionId === undefined) return false
  if (queryClient.getQueryData(queryKeys.sessionHistory(sessionId)) !== undefined) return false
  const store = storageOverride ?? (await defaultStorage())
  if (store === undefined) return false
  const raw = await store.getItem(key).catch(() => null)
  if (!raw) return false
  try {
    const parsed = JSON.parse(raw) as Partial<StoredTranscriptEnvelope>
    if (parsed.version !== 1 || !parsed.payload || !Array.isArray(parsed.payload.items)) return false
    if (queryClient.getQueryData(queryKeys.sessionHistory(sessionId)) !== undefined) return false
    queryClient.setQueryData(queryKeys.sessionHistory(sessionId), parsed.payload, { updatedAt: 0 })
    queryClient.setQueryData(
      queryKeys.sessionEvents(sessionId),
      { since: 0, items: parsed.payload.items, status: 'idle' },
      { updatedAt: 0 },
    )
    return true
  } catch {
    return false
  }
}

export async function persistCachedSessionTranscript(
  connection: MobileConnection | undefined,
  sessionId: string | undefined,
  payload: SessionHistoryPayload,
  storageOverride?: SessionListStorage,
): Promise<void> {
  const key = sessionTranscriptCacheKey(connection, sessionId)
  const indexKey = lruKey(connection)
  if (key === undefined || indexKey === undefined || sessionId === undefined) return
  const store = storageOverride ?? (await defaultStorage())
  if (store === undefined) return
  const envelope: StoredTranscriptEnvelope = {
    version: 1,
    cachedAt: Date.now(),
    payload: sanitizeHistoryPayload(payload),
  }
  await store.setItem(key, JSON.stringify(envelope)).catch(() => undefined)
  try {
    const rawIndex = await store.getItem(indexKey).catch(() => null)
    const list = rawIndex ? (JSON.parse(rawIndex) as unknown) : []
    const prev = Array.isArray(list)
      ? list.filter((id): id is string => typeof id === 'string' && id !== sessionId)
      : []
    const next = [sessionId, ...prev]
    const evicted = next.slice(MAX_CACHED_SESSIONS)
    const kept = next.slice(0, MAX_CACHED_SESSIONS)
    await store.setItem(indexKey, JSON.stringify(kept)).catch(() => undefined)
    const scope = mobileConnectionScope(connection)
    if (scope !== undefined && evicted.length > 0) {
      await Promise.all(
        evicted.map((oldId) => store.removeItem(`${TRANSCRIPT_CACHE_PREFIX}${scope}:${oldId}`).catch(() => undefined)),
      )
    }
  } catch {
    // Best-effort LRU cleanup.
  }
}
