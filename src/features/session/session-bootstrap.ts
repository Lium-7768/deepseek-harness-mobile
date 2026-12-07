import { MobileApi } from '@/api/mobile-api'
import { queryKeys } from '@/api/query-keys'
import { mergeEventItems } from '@/sync/event-items'
import { sessionWindow } from '@/sync/session-window'
import type { MobileSessionBootstrapPayload, SessionEventsPayload } from '@/types/mobile'
import type { QueryClient } from '@tanstack/react-query'

/** Seeds all per-session React Query slices from one combined `/bootstrap` response. */
export function applySessionBootstrap(
  queryClient: QueryClient,
  scope: { gatewayUrl?: string; deviceId?: string },
  sessionId: string,
  payload: MobileSessionBootstrapPayload,
): void {
  queryClient.setQueryData(queryKeys.sessionHistory(sessionId), payload.history)
  queryClient.setQueryData<SessionEventsPayload>(queryKeys.sessionEvents(sessionId), (current) => {
    const window = sessionWindow(mergeEventItems(current?.items ?? [], payload.history.items))
    return {
      status: payload.events.status,
      since: Math.max(current?.since ?? 0, payload.events.since),
      items: window.items,
      windowStartSeq: window.truncated ? window.items[0]?.seq : current?.windowStartSeq,
    }
  })
  queryClient.setQueryData(queryKeys.sessionInteractions(sessionId), payload.interactions)
  queryClient.setQueryData(queryKeys.sessionQueue(sessionId), payload.queue)
  queryClient.setQueryData(queryKeys.sessionJobs(sessionId), payload.jobs)
  queryClient.setQueryData(queryKeys.sessionSubagents(sessionId), payload.subagents)
  queryClient.setQueryData(queryKeys.sessionModels(scope.gatewayUrl, scope.deviceId, sessionId), payload.models)
  if (payload.goal !== undefined) {
    queryClient.setQueryData(queryKeys.sessionGoal(sessionId), { goal: payload.goal.goal })
  }
}

/** Runs one best-effort session bootstrap, falling back cleanly when talking to an older gateway. */
export async function hydrateSessionBootstrap(
  queryClient: QueryClient,
  client: MobileApi,
  scope: { gatewayUrl?: string; deviceId?: string },
  sessionId: string,
  signal?: AbortSignal,
): Promise<{ bootstrapped: boolean }> {
  const since = queryClient.getQueryData<SessionEventsPayload>(queryKeys.sessionEvents(sessionId))?.since ?? 0
  try {
    const api = signal === undefined ? client : client.withSignal(signal)
    const payload = await api.sessionBootstrap(sessionId, { since })
    applySessionBootstrap(queryClient, scope, sessionId, payload)
    return { bootstrapped: true }
  } catch (error) {
    if (signal?.aborted) throw error
    return { bootstrapped: false }
  }
}
