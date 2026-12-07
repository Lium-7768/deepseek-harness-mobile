import { queryKeys } from '@/api/query-keys'
import { mobileConnectionScope } from '@/state/connection-scope'
import type { MobileConnection, SessionListPayload } from '@/types/mobile'
import type { QueryClient } from '@tanstack/react-query'

const SESSION_LIST_CACHE_PREFIX = 'dsh.session-list.v1:'
/** Cap persisted session summaries so cold-start storage reads stay sub-millisecond. */
const MAX_PERSISTED_SESSIONS = 300

export interface SessionListStorage {
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  removeItem(key: string): Promise<void>
}

interface StoredSessionListEnvelope {
  version: 1
  cachedAt: number
  payload: SessionListPayload
}

async function defaultStorage(): Promise<SessionListStorage | undefined> {
  try {
    const loaded = await import('@react-native-async-storage/async-storage')
    return loaded.default as SessionListStorage
  } catch {
    return undefined
  }
}

export function sessionListCacheKey(connection: MobileConnection | undefined): string | undefined {
  const scope = mobileConnectionScope(connection)
  return scope === undefined ? undefined : `${SESSION_LIST_CACHE_PREFIX}${scope}`
}

function sanitizePayloadForCache(payload: SessionListPayload): SessionListPayload {
  const items = payload.items.slice(0, MAX_PERSISTED_SESSIONS).map((item) => {
    const { projections: _projections, ...lightweight } = item
    return lightweight
  })
  return {
    ...payload,
    items,
  }
}

function parseStoredSessionList(encoded: string | null): StoredSessionListEnvelope | undefined {
  if (encoded === null || encoded === '') return undefined
  try {
    const parsed: unknown = JSON.parse(encoded)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined
    const record = parsed as Record<string, unknown>
    if (record.version !== 1 || typeof record.cachedAt !== 'number') return undefined
    const payload = record.payload
    if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return undefined
    const items = (payload as Record<string, unknown>).items
    if (!Array.isArray(items)) return undefined
    return {
      version: 1,
      cachedAt: record.cachedAt,
      payload: payload as SessionListPayload,
    }
  } catch {
    return undefined
  }
}

/**
 * Hydrates the last known `sessionList` snapshot for a paired desktop into React Query
 * only when the live network fetch has not populated the cache yet, keeping `updatedAt`
 * at `0` so React Query still refreshes immediately from the gateway in the background.
 */
export async function hydrateCachedSessionList(
  queryClient: QueryClient,
  connection: MobileConnection | undefined,
  storageOverride?: SessionListStorage,
): Promise<boolean> {
  const cacheKey = sessionListCacheKey(connection)
  if (connection === undefined || cacheKey === undefined) return false
  const queryKey = queryKeys.sessionList(connection.gatewayUrl, connection.deviceId)
  if (queryClient.getQueryData(queryKey) !== undefined) return false
  const store = storageOverride ?? (await defaultStorage())
  if (store === undefined) return false
  const encoded = await store.getItem(cacheKey).catch(() => null)
  const envelope = parseStoredSessionList(encoded)
  if (envelope === undefined) return false
  if (queryClient.getQueryData(queryKey) !== undefined) return false
  queryClient.setQueryData(queryKey, envelope.payload, { updatedAt: 0 })
  return true
}

export async function persistCachedSessionList(
  connection: MobileConnection | undefined,
  payload: SessionListPayload,
  storageOverride?: SessionListStorage,
): Promise<void> {
  const cacheKey = sessionListCacheKey(connection)
  if (cacheKey === undefined) return
  const store = storageOverride ?? (await defaultStorage())
  if (store === undefined) return
  const envelope: StoredSessionListEnvelope = {
    version: 1,
    cachedAt: Date.now(),
    payload: sanitizePayloadForCache(payload),
  }
  await store.setItem(cacheKey, JSON.stringify(envelope)).catch(() => undefined)
}

export async function clearCachedSessionList(
  connection: MobileConnection | undefined,
  storageOverride?: SessionListStorage,
): Promise<void> {
  const cacheKey = sessionListCacheKey(connection)
  if (cacheKey === undefined) return
  const store = storageOverride ?? (await defaultStorage())
  if (store === undefined) return
  await store.removeItem(cacheKey).catch(() => undefined)
}
