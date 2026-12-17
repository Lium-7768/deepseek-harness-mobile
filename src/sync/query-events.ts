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

interface ActiveAssistantAttempt {
  attemptId: string
  turn: number
  step: number
}

const activeAssistantAttempts = new Map<string, ActiveAssistantAttempt>()

export function applyMobileStreamEvent(queryClient: QueryClient, event: MobileStreamEvent): void {
  const sessionId = event.sessionId
  switch (event.type) {
    case 'session/event': {
      if (sessionId === undefined || event.payload.event === undefined) return
      applySessionEventBatch(queryClient, sessionId, [event])
      return
    }
    case 'session/assistant-stream': {
      if (sessionId === undefined) return
      applyAssistantStreamBatch(queryClient, sessionId, [event])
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
      void queryClient.invalidateQueries({ predicate: (query) => isSessionListQuery(query.queryKey) })
      if (sessionId !== undefined && event.type === 'question/requested')
        void noteInteractionRequested(sessionId, 'ask', firstQuestion(event.payload))
      if (sessionId !== undefined && event.type === 'approval/requested') {
        const rpcId =
          typeof event.rpcId === 'string' && event.rpcId !== ''
            ? event.rpcId
            : typeof event.payload.rpcId === 'string' && event.payload.rpcId !== ''
              ? event.payload.rpcId
              : undefined
        const approvalId =
          typeof event.payload.approvalId === 'string' && event.payload.approvalId !== ''
            ? event.payload.approvalId
            : undefined
        void noteInteractionRequested(
          sessionId,
          'approve',
          approvalTool(event.payload),
          rpcId === undefined ? undefined : { rpcId, ...(approvalId === undefined ? {} : { approvalId }) },
        )
      }
      return
    case 'host/session-status':
      if (sessionId !== undefined && typeof event.payload.running === 'boolean') {
        updateSessionStatus(queryClient, sessionId, event.payload.running)
        noteSessionRunning(sessionId, event.payload.running)
      }
      return
    case 'host/read-state-changed':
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
      activeAssistantAttempts.clear()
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
 * Applies a coalesced slice of stream events, merging per-session `session/event` and
 * `session/assistant-stream` bursts into minimal React Query cache writes (~40 Hz).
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
    if (current.type === 'session/assistant-stream' && current.sessionId !== undefined) {
      const sessionId = current.sessionId
      const grouped: MobileStreamEvent[] = [current]
      index += 1
      while (index < events.length) {
        const next = events[index]!
        if (next.type !== 'session/assistant-stream' || next.sessionId !== sessionId) break
        grouped.push(next)
        index += 1
      }
      applyAssistantStreamBatch(queryClient, sessionId, grouped)
      continue
    }
    applyMobileStreamEvent(queryClient, current)
    index += 1
  }
}

/** True when a stream frame settles a step or turn and should flush without waiting for the batch timer. */
export function isImmediateFlushStreamEvent(event: MobileStreamEvent): boolean {
  if (event.type === 'session/assistant-stream') {
    const frame = isPlainObject(event.payload.frame) ? event.payload.frame : undefined
    return frame?.type !== 'chunk'
  }
  if (event.type !== 'session/event') return true
  const inner = event.payload.event
  if (!isPlainObject(inner)) return false
  const innerType = inner.type
  if (typeof innerType !== 'string') return false
  return (
    innerType === 'turn/start' ||
    innerType === 'turn/end' ||
    innerType === 'turn/error' ||
    innerType === 'assistant/message' ||
    innerType.startsWith('goal/')
  )
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function expandBaselineRecords(records: readonly unknown[], turn: number, step: number): SessionEventItem[] {
  const items: SessionEventItem[] = []
  for (const raw of records) {
    if (!isPlainObject(raw) || typeof raw.type !== 'string') continue
    if (raw.type === 'text-chunks' && typeof raw.index === 'number' && Array.isArray(raw.texts)) {
      const text = raw.texts.filter((t): t is string => typeof t === 'string').join('')
      if (text !== '') {
        items.push({
          event: {
            type: 'assistant/chunk',
            data: { turn, step, chunk: { type: 'text-delta', index: raw.index, text } },
          },
        })
      }
      continue
    }
    if (raw.type === 'reasoning-chunks' && typeof raw.index === 'number' && Array.isArray(raw.texts)) {
      const text = raw.texts.filter((t): t is string => typeof t === 'string').join('')
      if (text !== '') {
        items.push({
          event: {
            type: 'assistant/chunk',
            data: { turn, step, chunk: { type: 'reasoning-delta', index: raw.index, text } },
          },
        })
      }
      continue
    }
    if (raw.type === 'tool-call-chunks' && typeof raw.id === 'string' && Array.isArray(raw.args)) {
      const argumentsDelta = raw.args.filter((t): t is string => typeof t === 'string').join('')
      items.push({
        event: {
          type: 'assistant/chunk',
          data: {
            turn,
            step,
            chunk: {
              type: 'tool-call-delta',
              id: raw.id,
              ...(typeof raw.name === 'string' ? { name: raw.name } : {}),
              argumentsDelta,
            },
          },
        },
      })
      continue
    }
    if (raw.type === 'chunk' && isPlainObject(raw.chunk)) {
      items.push({
        event: {
          type: 'assistant/chunk',
          data: { turn, step, chunk: raw.chunk },
        },
      })
    }
  }
  return items
}

function applyAssistantStreamBatch(
  queryClient: QueryClient,
  sessionId: string,
  streamEvents: readonly MobileStreamEvent[],
): void {
  let clearTransient = false
  let clearStepKey: string | undefined
  let markRunning = false
  const appended: SessionEventItem[] = []

  for (const streamEvent of streamEvents) {
    const baseline = isPlainObject(streamEvent.payload.baseline) ? streamEvent.payload.baseline : undefined
    if (baseline !== undefined) {
      clearTransient = true
      appended.length = 0
      const attempt = isPlainObject(baseline.activeAttempt) ? baseline.activeAttempt : undefined
      if (
        attempt !== undefined &&
        typeof attempt.attemptId === 'string' &&
        typeof attempt.turn === 'number' &&
        typeof attempt.step === 'number'
      ) {
        activeAssistantAttempts.set(sessionId, {
          attemptId: attempt.attemptId,
          turn: attempt.turn,
          step: attempt.step,
        })
        markRunning = true
        if (Array.isArray(attempt.stream)) {
          appended.push(...expandBaselineRecords(attempt.stream, attempt.turn, attempt.step))
        }
      } else {
        activeAssistantAttempts.delete(sessionId)
      }
      continue
    }

    const frame = isPlainObject(streamEvent.payload.frame) ? streamEvent.payload.frame : undefined
    if (frame === undefined || typeof frame.type !== 'string') continue
    if (frame.type === 'start') {
      if (typeof frame.attemptId === 'string' && typeof frame.turn === 'number' && typeof frame.step === 'number') {
        activeAssistantAttempts.set(sessionId, {
          attemptId: frame.attemptId,
          turn: frame.turn,
          step: frame.step,
        })
        clearTransient = true
        markRunning = true
      }
      continue
    }
    if (frame.type === 'chunk') {
      const active = activeAssistantAttempts.get(sessionId)
      if (active === undefined) continue
      if (typeof frame.attemptId === 'string' && frame.attemptId !== active.attemptId) continue
      if (!isPlainObject(frame.chunk)) continue
      markRunning = true
      appended.push({
        event: {
          type: 'assistant/chunk',
          ...(typeof frame.time === 'number' ? { time: frame.time } : {}),
          data: {
            turn: active.turn,
            step: active.step,
            chunk: frame.chunk,
          },
        },
      })
      continue
    }
    if (frame.type === 'end') {
      const active = activeAssistantAttempts.get(sessionId)
      if (active !== undefined && (typeof frame.attemptId !== 'string' || frame.attemptId === active.attemptId)) {
        const outcome = isPlainObject(frame.outcome) ? frame.outcome : undefined
        if (outcome?.kind === 'abandoned') {
          clearStepKey = `${active.turn}:${active.step}`
        }
        activeAssistantAttempts.delete(sessionId)
      }
    }
  }

  if (!clearTransient && clearStepKey === undefined && appended.length === 0) return

  queryClient.setQueryData<SessionEventsPayload>(queryKeys.sessionEvents(sessionId), (current) => {
    let items = current?.items ?? []
    if (clearTransient) {
      items = items.filter((item) => item.seq !== undefined || item.event.type !== 'assistant/chunk')
    } else if (clearStepKey !== undefined) {
      items = items.filter((item) => {
        if (item.seq !== undefined || item.event.type !== 'assistant/chunk') return true
        const data = isPlainObject(item.event.data) ? item.event.data : item.event
        return `${String(data.turn)}:${String(data.step)}` !== clearStepKey
      })
    }
    if (appended.length > 0) {
      items = [...items, ...appended]
    }
    const window = items.length > LIVE_WINDOW_LIMIT ? sessionWindow(items) : { items, truncated: false }
    return {
      since: current?.since ?? 0,
      items: window.items,
      ...(window.truncated
        ? { windowStartSeq: window.items[0]?.seq }
        : current?.windowStartSeq === undefined
          ? {}
          : { windowStartSeq: current.windowStartSeq }),
      status: markRunning ? 'running' : (current?.status ?? 'idle'),
    }
  })
}

function isGoalEvent(value: unknown): boolean {
  return isPlainObject(value) && typeof value.type === 'string' && value.type.startsWith('goal/')
}

/** A sequence gap refreshes history at most this often per session. */
const GAP_REFRESH_MS = 5_000
const lastGapRefresh = new Map<string, number>()

/** Test seam: forget the gap-refresh throttle and transient assistant stream attempts. */
export function resetGapRefreshThrottle(): void {
  lastGapRefresh.clear()
  activeAssistantAttempts.clear()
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
          void queryClient.invalidateQueries({
            predicate: (query) => query.queryKey[0] === 'subagent-history' && query.queryKey[2] === sessionId,
          })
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
  if (refreshHistory) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.sessionHistory(sessionId) })
    void queryClient.invalidateQueries({
      predicate: (query) => query.queryKey[0] === 'subagent-history' && query.queryKey[2] === sessionId,
    })
  }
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
  return isPlainObject(value) && value.type === 'turn/end'
}

function turnFailureNotice(value: unknown): { failed: boolean; detail?: string } {
  if (!isPlainObject(value)) return { failed: false }
  const data = isPlainObject(value.data) ? value.data : value
  if (value.type === 'turn/error') {
    const err = isPlainObject(data.error) ? data.error : undefined
    const detail =
      typeof err?.message === 'string' ? err.message : typeof data.message === 'string' ? data.message : undefined
    return { failed: true, ...(detail === undefined ? {} : { detail }) }
  }
  if (value.type === 'turn/end') {
    const reason = isPlainObject(data.reason) ? data.reason : undefined
    if (reason?.kind === 'error') {
      const err = isPlainObject(reason.error) ? reason.error : undefined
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
  if (!isPlainObject(first)) return undefined
  const text = first.question
  return typeof text === 'string' ? text : undefined
}

/** The tool name in an `approval/requested` payload, for the notice's detail line. */
function approvalTool(payload: Record<string, unknown>): string | undefined {
  const tool = payload.toolName
  return typeof tool === 'string' ? tool : undefined
}
