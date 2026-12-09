import { MobileApi, MobileApiError, mobileAuthorization } from '@/api/mobile-api'
import { queryKeys } from '@/api/query-keys'
import type { ActiveSubagentSelection } from '@/state/session-selection'
import type { MobileConnection, MobileStreamEvent, MobileSyncStatus, SessionEventsPayload } from '@/types/mobile'
import type { QueryClient } from '@tanstack/react-query'
import { requiresRePair } from './errors'
import { mergeEventItems } from './event-items'
import { consumeEventStream, type StreamFetch } from './event-stream'
import { applyMobileStreamEvent, applyMobileStreamEventBatch, isImmediateFlushStreamEvent } from './query-events'
import { sessionWindow } from './session-window'

const RETRY_DELAYS = [1_000, 2_000, 5_000, 10_000]
const HANDSHAKE_TIMEOUT = 15_000
// Gateway emits a comment heartbeat regularly, including while sessions are idle.
const IDLE_TIMEOUT = 45_000
/** Live sessions hydrated at once after a reconnect; the rest wait for the next batch. */
const HYDRATE_CONCURRENCY = 4
/** Coalesce high-frequency streaming chunk deltas to ~40 Hz so React commits at frame cadence. */
export const STREAM_EVENT_BATCH_MS = 24

interface SyncOptions {
  connection: MobileConnection
  queryClient: QueryClient
  fetchStream: StreamFetch
  setStatus(status: MobileSyncStatus): void
  markEvent(): void
  onUnauthorized(): void
  /** Optional foreground session reader so an open idle conversation stays subscribed to desktop actions. */
  getActiveSessionId?: () => string | undefined
  /** Optional listener invoked whenever the user switches foreground conversations. */
  subscribeActiveSession?: (listener: (sessionId: string | undefined) => void) => () => void
  /** Optional foreground subagent reader so an open subagent screen streams live events over SSE. */
  getActiveSubagent?: () => ActiveSubagentSelection | undefined
  /** Optional listener invoked whenever the user opens or leaves a subagent screen. */
  subscribeActiveSubagent?: (listener: (target: ActiveSubagentSelection | undefined) => void) => () => void
}

/** One foreground connection lifetime. Stopping it invalidates all pending callbacks and HTTP work. */
export function startMobileSync(options: SyncOptions): () => void {
  const { connection, queryClient, setStatus } = options
  let stopped = false
  let attempt = 0
  let retry: ReturnType<typeof setTimeout> | undefined
  let active: AbortController | undefined
  let watchActiveSession: ((sessionId: string | undefined) => void) | undefined
  let watchActiveSubagent: ((target: ActiveSubagentSelection | undefined) => void) | undefined

  const unsubscribeActiveSession = options.subscribeActiveSession?.((sessionId) => {
    watchActiveSession?.(sessionId)
  })
  const unsubscribeActiveSubagent = options.subscribeActiveSubagent?.((target) => {
    watchActiveSubagent?.(target)
  })

  const open = (): void => {
    if (stopped) return
    const controller = new AbortController()
    active = controller
    const valid = (): boolean => !stopped && !controller.signal.aborted && active === controller
    let api: MobileApi
    try {
      api = new MobileApi(connection, { signal: controller.signal })
    } catch {
      stopped = true
      controller.abort()
      setStatus('disconnected')
      options.onUnauthorized()
      return
    }
    const subscribed = new Set<string>()
    const pending = new Set<string>()
    const seen = new Set<string>()
    let ready = false
    let watchdog: ReturnType<typeof setTimeout>
    let flushTimer: ReturnType<typeof setTimeout> | undefined
    let bufferedEvents: MobileStreamEvent[] = []

    const clearBufferedEvents = (): void => {
      if (flushTimer !== undefined) {
        clearTimeout(flushTimer)
        flushTimer = undefined
      }
      bufferedEvents = []
    }
    const flushBufferedEvents = (): void => {
      if (flushTimer !== undefined) {
        clearTimeout(flushTimer)
        flushTimer = undefined
      }
      if (bufferedEvents.length === 0) return
      const batch = bufferedEvents
      bufferedEvents = []
      applyMobileStreamEventBatch(queryClient, batch)
    }
    const armWatchdog = (delay: number): void => {
      clearTimeout(watchdog)
      watchdog = setTimeout(() => {
        if (!valid()) return
        flushBufferedEvents()
        controller.abort()
        reconnect()
      }, delay)
    }
    const failUnauthorized = (): void => {
      clearTimeout(watchdog)
      clearBufferedEvents()
      if (!valid()) return
      stopped = true
      controller.abort()
      setStatus('disconnected')
      options.onUnauthorized()
    }
    const isUnauthorized = (error: unknown): boolean =>
      requiresRePair(error) || (error instanceof MobileApiError && error.kind === 'credentials')
    const reconnect = (): void => {
      clearTimeout(watchdog)
      flushBufferedEvents()
      if (stopped || active !== controller || retry !== undefined) return
      controller.abort()
      setStatus('disconnected')
      const delay = RETRY_DELAYS[Math.min(attempt++, RETRY_DELAYS.length - 1)]
      retry = setTimeout(() => {
        retry = undefined
        open()
      }, delay)
    }
    const hydrate = async (sessionId: string): Promise<void> => {
      if (sessionId === '' || !valid() || subscribed.has(sessionId) || pending.has(sessionId)) return
      pending.add(sessionId)
      try {
        const cursor = queryClient.getQueryData<SessionEventsPayload>(queryKeys.sessionEvents(sessionId))?.since ?? 0
        const subscription = await api.createSessionSubscription(sessionId, cursor)
        if (!valid()) return
        queryClient.setQueryData<SessionEventsPayload>(queryKeys.sessionEvents(sessionId), (current) => {
          const window = sessionWindow(mergeEventItems(current?.items ?? [], subscription.snapshot.items))
          return {
            ...current,
            since: Math.max(current?.since ?? 0, subscription.snapshotSeq),
            items: window.items,
            windowStartSeq: window.truncated ? window.items[0]?.seq : current?.windowStartSeq,
            status: subscription.snapshot.status,
          }
        })
        queryClient.setQueryData(queryKeys.sessionQueue(sessionId), subscription.snapshot.queue)
        queryClient.setQueryData(queryKeys.sessionJobs(sessionId), subscription.snapshot.jobs)
        queryClient.setQueryData(queryKeys.sessionInteractions(sessionId), {
          items: subscription.snapshot.interactions,
        })
        await api.activateSessionSubscription(
          subscription.subscriptionId,
          subscription.activationToken,
          subscription.snapshotSeq,
        )
        if (!valid()) return
        subscribed.add(sessionId)
        void queryClient.invalidateQueries({ queryKey: queryKeys.sessionHistory(sessionId) })
      } catch (error) {
        if (!valid()) return
        if (isUnauthorized(error)) {
          failUnauthorized()
          return
        }
        if (error instanceof MobileApiError && error.kind === 'session-not-found') return
        reconnect()
      } finally {
        pending.delete(sessionId)
      }
    }

    const hydrateSubagent = async (target: ActiveSubagentSelection): Promise<void> => {
      const { parentSessionId, childSessionId, mode } = target
      const subKey = `subagent:${parentSessionId}:${childSessionId}`
      if (childSessionId === '' || parentSessionId === '' || !valid() || subscribed.has(subKey) || pending.has(subKey))
        return
      pending.add(subKey)
      try {
        const cursor =
          queryClient.getQueryData<SessionEventsPayload>(queryKeys.sessionEvents(childSessionId))?.since ?? 0
        const subscription = await api.createSubagentSubscription(parentSessionId, childSessionId, mode, cursor)
        if (!valid()) return
        queryClient.setQueryData<SessionEventsPayload>(queryKeys.sessionEvents(childSessionId), (current) => {
          const window = sessionWindow(mergeEventItems(current?.items ?? [], subscription.snapshot.items))
          return {
            ...current,
            since: Math.max(current?.since ?? 0, subscription.snapshotSeq),
            items: window.items,
            windowStartSeq: window.truncated ? window.items[0]?.seq : current?.windowStartSeq,
            status: subscription.snapshot.status,
          }
        })
        await api.activateSessionSubscription(
          subscription.subscriptionId,
          subscription.activationToken,
          subscription.snapshotSeq,
        )
        if (!valid()) return
        subscribed.add(subKey)
      } catch (error) {
        if (!valid()) return
        if (isUnauthorized(error)) {
          failUnauthorized()
          return
        }
        // Older gateways without subagent SSE return 404/not-found; the subagent view falls back cleanly.
      } finally {
        pending.delete(subKey)
      }
    }

    watchActiveSession = (sessionId) => {
      if (ready && valid() && sessionId !== undefined && sessionId !== '') {
        void hydrate(sessionId)
      }
    }
    watchActiveSubagent = (target) => {
      if (ready && valid() && target !== undefined) {
        void hydrateSubagent(target)
      }
    }

    setStatus('connecting')
    armWatchdog(HANDSHAKE_TIMEOUT)
    void consumeEventStream(
      options.fetchStream,
      `${api.gatewayUrl}/v1/events`,
      mobileAuthorization(connection),
      controller.signal,
      (event) => {
        if (!valid() || seen.has(event.eventId)) return
        seen.add(event.eventId)
        if (seen.size > 512) seen.delete(seen.values().next().value!)
        options.markEvent()
        if (event.type === 'gateway/ready') {
          ready = true
          attempt = 0
          setStatus('connected')
          armWatchdog(IDLE_TIMEOUT)
          const activeSessionId = options.getActiveSessionId?.()
          if (activeSessionId !== undefined && activeSessionId !== '') {
            void hydrate(activeSessionId)
          }
          const activeSubagent = options.getActiveSubagent?.()
          if (activeSubagent !== undefined) {
            void hydrateSubagent(activeSubagent)
          }
          void api
            .runningSessions()
            .then(async (snapshot) => {
              if (!valid()) return
              const ids = snapshot.sessionIds
              for (let start = 0; start < ids.length; start += HYDRATE_CONCURRENCY) {
                await Promise.allSettled(ids.slice(start, start + HYDRATE_CONCURRENCY).map((id) => hydrate(id)))
              }
            })
            .catch((error) => {
              if (!valid()) return
              if (isUnauthorized(error)) failUnauthorized()
              else reconnect()
            })
        }
        if (event.type === 'host/session-status' && event.sessionId && event.payload.running === true)
          void hydrate(event.sessionId)
        if (event.type === 'session/event' || event.type === 'session/assistant-stream') {
          bufferedEvents.push(event)
          if (isImmediateFlushStreamEvent(event)) {
            flushBufferedEvents()
          } else if (flushTimer === undefined) {
            flushTimer = setTimeout(() => {
              flushTimer = undefined
              if (valid()) flushBufferedEvents()
              else clearBufferedEvents()
            }, STREAM_EVENT_BATCH_MS)
          }
          return
        }
        flushBufferedEvents()
        applyMobileStreamEvent(queryClient, event)
      },
      () => {
        if (ready && valid()) armWatchdog(IDLE_TIMEOUT)
      },
    )
      .then(() => {
        if (valid()) reconnect()
      })
      .catch((error) => {
        if (!valid()) return
        if (isUnauthorized(error)) failUnauthorized()
        else reconnect()
      })
      .finally(() => {
        clearTimeout(watchdog)
        if (valid()) flushBufferedEvents()
        else clearBufferedEvents()
      })
  }
  open()
  return () => {
    stopped = true
    watchActiveSession = undefined
    watchActiveSubagent = undefined
    unsubscribeActiveSession?.()
    unsubscribeActiveSubagent?.()
    if (retry !== undefined) clearTimeout(retry)
    active?.abort()
    setStatus('disconnected')
  }
}
