import { queryKeys } from '@/api/query-keys'
import {
  noteInteractionRequested,
  noteReadState,
  noteSessionFailed,
  noteSessionRunning,
} from '@/state/completion-notices'
import type { MobileStreamEvent, SessionEventItem, SessionEventsPayload } from '@/types/mobile'
import type { QueryClient } from '@tanstack/react-query'
import { LIVE_WINDOW_LIMIT, sessionWindow } from './session-window'

export function applyMobileStreamEvent(queryClient: QueryClient, event: MobileStreamEvent): void {
  const sessionId = event.sessionId
  switch (event.type) {
    case 'session/event': {
      if (sessionId === undefined || event.payload.event === undefined) return
      applySessionEventBatch(queryClient, sessionId, [event])
      return
    }
    case 'session/queue':
      if (sessionId === undefined || !Array.isArray(event.payload.items)) return
      queryClient.setQueryData(queryKeys.sessionQueue(sessionId), { items: event.payload.items })
      return
    case 'session/jobs':
      if (sessionId === undefined || !Array.isArray(event.payload.jobs)) return
      queryClient.setQueryData(queryKeys.sessionJobs(sessionId), { items: event.payload.jobs })
      return
    case 'approval/requested':
    case 'approval/resolved':
    case 'question/requested':
    case 'question/resolved':
      if (sessionId !== undefined)
        void queryClient.invalidateQueries({ queryKey: queryKeys.sessionInteractions(sessionId) })
      // A turn that stops for an answer cannot continue without the reader, so the two
      // request events are worth a notice; the resolutions are not.
      if (sessionId !== undefined && event.type === 'question/requested')
        void noteInteractionRequested(sessionId, 'ask', firstQuestion(event.payload))
      if (sessionId !== undefined && event.type === 'approval/requested')
        void noteInteractionRequested(sessionId, 'approve', approvalTool(event.payload))
      return
    case 'host/session-status':
      if (sessionId !== undefined && typeof event.payload.running === 'boolean') {
        updateSessionStatus(queryClient, sessionId, event.payload.running)
        noteSessionRunning(sessionId, event.payload.running)
      }
      return
    case 'host/read-state-changed':
      // The Host changed which conversations are unread — a turn completed while the app
      // was away, or the desktop acknowledged one. The badge follows the Host, not a
      // local count, so the two clients never disagree.
      if (Array.isArray(event.payload.items)) noteReadState(event.payload.items)
      return
    case 'host/session-added':
    case 'host/session-removed':
    case 'host/workspace-changed':
    case 'host/workspace-removed':
    case 'host/workspace-order-changed':
    case 'host/archived-sessions-changed':
      void queryClient.invalidateQueries({ predicate: (query) => isSessionListQuery(query.queryKey) })
      return
    case 'gateway/ready':
      void queryClient.invalidateQueries({ queryKey: queryKeys.sessionGoal() })
      void queryClient.invalidateQueries({ queryKey: queryKeys.sessionHistory() })
      void queryClient.invalidateQueries({ queryKey: queryKeys.sessionEvents() })
      void queryClient.invalidateQueries({ queryKey: queryKeys.sessionInteractions() })
      void queryClient.invalidateQueries({ queryKey: queryKeys.sessionQueue() })
      void queryClient.invalidateQueries({ queryKey: queryKeys.sessionJobs() })
      void queryClient.invalidateQueries({ queryKey: queryKeys.sessionSubagents() })
      void queryClient.invalidateQueries({ queryKey: queryKeys.subagentHistory() })
      void queryClient.invalidateQueries({ predicate: (query) => isSessionListQuery(query.queryKey) })
      return
    case 'session/subscribed':
      return
    default:
      if (sessionId !== undefined) void queryClient.invalidateQueries({ queryKey: queryKeys.sessionHistory(sessionId) })
  }
}

/**
 * Applies a coalesced slice of stream events, merging per-session `session/event` bursts
 * into a single React Query cache write so high-frequency LLM deltas render once per frame.
 */
export function applyMobileStreamEventBatch(queryClient: QueryClient, events: readonly MobileStreamEvent[]): void {
  let index = 0
  while (index < events.length) {
    const current = events[index]!
    if (current.type === 'session/event' && current.sessionId !== undefined && current.payload.event !== undefined) {
      const sessionId = current.sessionId
      const grouped: MobileStreamEvent[] = [current]
      index += 1
      while (index < events.length) {
        const next = events[index]!
        if (next.type !== 'session/event' || next.sessionId !== sessionId) break
        if (next.payload.event !== undefined) grouped.push(next)
        index += 1
      }
      applySessionEventBatch(queryClient, sessionId, grouped)
      continue
    }
    applyMobileStreamEvent(queryClient, current)
    index += 1
  }
}

/** True when a `session/event` frame settles a step or turn and should flush without waiting for the batch timer. */
export function isImmediateFlushStreamEvent(event: MobileStreamEvent): boolean {
  if (event.type !== 'session/event') return true
  const inner = event.payload.event
  if (inner === null || typeof inner !== 'object' || Array.isArray(inner)) return false
  const innerType = (inner as Record<string, unknown>).type
  if (typeof innerType !== 'string') return false
  return (
    innerType === 'turn/start' ||
    innerType === 'turn/end' ||
    innerType === 'turn/error' ||
    innerType === 'assistant/message' ||
    innerType.startsWith('goal/')
  )
}

function isGoalEvent(value: unknown): boolean {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    typeof (value as Record<string, unknown>).type === 'string' &&
    ((value as Record<string, unknown>).type as string).startsWith('goal/')
  )
}

/** A sequence gap refreshes history at most this often per session. */
const GAP_REFRESH_MS = 5_000
const lastGapRefresh = new Map<string, number>()

/** Test seam: forget the gap-refresh throttle. */
export function resetGapRefreshThrottle(): void {
  lastGapRefresh.clear()
}

function applySessionEventBatch(
  queryClient: QueryClient,
  sessionId: string,
  streamEvents: readonly MobileStreamEvent[],
): void {
  const incoming: SessionEventItem[] = []
  let refreshGoal = false
  let refreshHistory = false
  for (const streamEvent of streamEvents) {
    const rawEvent = streamEvent.payload.event
    if (rawEvent === undefined) continue
    incoming.push({
      ...(streamEvent.seq === undefined ? {} : { seq: streamEvent.seq }),
      ...(streamEvent.payload.view === undefined ? {} : { view: streamEvent.payload.view }),
      event: rawEvent as Record<string, unknown>,
    })
    const failure = turnFailureNotice(rawEvent)
    if (failure.failed) void noteSessionFailed(sessionId, failure.detail)
    const goalChanged = isGoalEvent(rawEvent)
    if (goalChanged) refreshGoal = true
    if (goalChanged || isTurnEnd(rawEvent) || failure.failed) refreshHistory = true
  }
  if (incoming.length === 0) return

  let expectedAfter = queryClient.getQueryData<SessionEventsPayload>(queryKeys.sessionEvents(sessionId))?.since ?? 0
  for (const item of incoming) {
    if (item.seq !== undefined) {
      if (expectedAfter > 0 && item.seq > expectedAfter + 1) {
        const now = Date.now()
        const lastRefresh = lastGapRefresh.get(sessionId)
        if (lastRefresh === undefined || now - lastRefresh >= GAP_REFRESH_MS) {
          lastGapRefresh.set(sessionId, now)
          void queryClient.invalidateQueries({ queryKey: queryKeys.sessionHistory(sessionId) })
        }
        break
      }
      expectedAfter = Math.max(expectedAfter, item.seq)
    }
  }

  queryClient.setQueryData<SessionEventsPayload>(queryKeys.sessionEvents(sessionId), (current) => {
    const base = current?.items ?? []
    let next: SessionEventItem[] | undefined
    let since = current?.since ?? 0
    let status = current?.status
    let sawSettledMessage = false
    for (const item of incoming) {
      const target = next ?? base
      if (item.seq !== undefined) {
        const last = target[target.length - 1]
        if (last?.seq === item.seq) continue
        if (target.some((existing) => existing.seq === item.seq)) continue
      }
      if (next === undefined) next = [...base]
      next.push(item)
      if (item.seq !== undefined && item.seq > since) since = item.seq
      status = statusAfterSessionEvent(status, item.event)
      if (item.event.type === 'assistant/message') sawSettledMessage = true
    }
    if (next === undefined) return current
    const window =
      sawSettledMessage || next.length > LIVE_WINDOW_LIMIT ? sessionWindow(next) : { items: next, truncated: false }
    return {
      since,
      items: window.items,
      windowStartSeq: window.truncated ? window.items[0]?.seq : current?.windowStartSeq,
      status: status ?? 'idle',
    }
  })

  if (refreshGoal) void queryClient.invalidateQueries({ queryKey: queryKeys.sessionGoal(sessionId) })
  if (refreshHistory) void queryClient.invalidateQueries({ queryKey: queryKeys.sessionHistory(sessionId) })
}

function statusAfterSessionEvent(
  current: SessionEventsPayload['status'] | undefined,
  event: Record<string, unknown>,
): SessionEventsPayload['status'] {
  if (event.type === 'turn/start') return 'running'
  if (event.type === 'turn/end' || event.type === 'turn/error') return 'idle'
  return current ?? 'idle'
}

function updateSessionStatus(queryClient: QueryClient, sessionId: string, running: boolean): void {
  queryClient.setQueryData<SessionEventsPayload>(queryKeys.sessionEvents(sessionId), (current) => ({
    ...current,
    since: current?.since ?? 0,
    items: current?.items ?? [],
    status: running ? 'running' : 'idle',
  }))
}

function isSessionListQuery(queryKey: readonly unknown[]): boolean {
  return queryKey[0] === 'session-list' || queryKey[0] === 'session-list-for-session'
}

function isTurnEnd(value: unknown): boolean {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  return (value as Record<string, unknown>).type === 'turn/end'
}

function turnFailureNotice(value: unknown): { failed: boolean; detail?: string } {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return { failed: false }
  const event = value as Record<string, unknown>
  const data =
    event.data !== null && typeof event.data === 'object' && !Array.isArray(event.data)
      ? (event.data as Record<string, unknown>)
      : event
  if (event.type === 'turn/error') {
    const err =
      data.error !== null && typeof data.error === 'object' ? (data.error as Record<string, unknown>) : undefined
    const detail =
      typeof err?.message === 'string' ? err.message : typeof data.message === 'string' ? data.message : undefined
    return { failed: true, ...(detail === undefined ? {} : { detail }) }
  }
  if (event.type === 'turn/end') {
    const reason =
      data.reason !== null && typeof data.reason === 'object' && !Array.isArray(data.reason)
        ? (data.reason as Record<string, unknown>)
        : undefined
    if (reason?.kind === 'error') {
      const err =
        reason.error !== null && typeof reason.error === 'object' && !Array.isArray(reason.error)
          ? (reason.error as Record<string, unknown>)
          : undefined
      const detail = typeof err?.message === 'string' ? err.message : undefined
      return { failed: true, ...(detail === undefined ? {} : { detail }) }
    }
  }
  return { failed: false }
}

/** The first question in a `question/requested` payload, for the notice's detail line. */
function firstQuestion(payload: Record<string, unknown>): string | undefined {
  const questions = payload.questions
  if (!Array.isArray(questions)) return undefined
  const first: unknown = questions[0]
  if (first === null || typeof first !== 'object') return undefined
  const text = (first as Record<string, unknown>).question
  return typeof text === 'string' ? text : undefined
}

/** The tool name in an `approval/requested` payload, for the notice's detail line. */
function approvalTool(payload: Record<string, unknown>): string | undefined {
  const tool = payload.toolName
  return typeof tool === 'string' ? tool : undefined
}
