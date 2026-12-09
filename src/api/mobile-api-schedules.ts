import { isGoalRef, isGoalView } from '@/api/goal-payload'
import { t as message } from '@/locale'
import type {
  MobileAccountBalance,
  MobileAccountProfile,
  MobileCommandDescriptor,
  MobileGoalRef,
  MobileGoalView,
  MobileReferencePayload,
  MobileScheduleCreateRequest,
  MobileScheduleDeleteInactiveResult,
  MobileScheduleEntry,
  MobileScheduleHistoryPage,
  MobileSchedulePatch,
  MobileSkillDescriptor,
} from '@/types/mobile'
import { createError, MobileApiError } from './mobile-api-errors'
import {
  accountClientMetadata,
  isAccountProfile,
  isAccountWallet,
  isCommandDescriptor,
  isRecord,
  isReferenceFile,
  isReferenceSession,
  isScheduleEntry,
  isScheduleHistoryPage,
  isSkillDescriptor,
} from './mobile-api-guards'

export type GatewayJsonPoster = <T = unknown>(path: string, body: object) => Promise<T>

function rethrowUnsupportedSchedule(
  error: unknown,
  messageKey: 'schedule.unsupported' | 'schedule.detailEditUnsupported',
): never {
  if (
    error instanceof MobileApiError &&
    ((error.diagnostic.status === 404 && error.diagnostic.code === 'not-found') ||
      error.diagnostic.code === 'schedule-unsupported')
  ) {
    throw createError(
      'unsupported',
      message(messageKey),
      {
        code: error.diagnostic.code,
        status: error.diagnostic.status,
        rawMessage: error.diagnostic.rawMessage,
      },
      false,
    )
  }
  throw error
}

export async function fetchSchedulesCatalog(post: GatewayJsonPoster): Promise<{ items: MobileScheduleEntry[] }> {
  let result: unknown
  try {
    result = await post('/v1/schedules/catalog', {})
  } catch (error) {
    rethrowUnsupportedSchedule(error, 'schedule.unsupported')
  }
  if (!isRecord(result) || !Array.isArray(result.items) || !result.items.every(isScheduleEntry))
    throw createError('protocol', message('errors.responseInvalid'))
  return { items: result.items }
}

export async function requestCreateSchedule(
  post: GatewayJsonPoster,
  request: MobileScheduleCreateRequest,
): Promise<void> {
  const result = await post<unknown>('/v1/schedules/create', { request })
  if (!isRecord(result)) throw createError('protocol', message('errors.responseInvalid'))
}

export async function requestDeleteInactiveSchedules(
  post: GatewayJsonPoster,
): Promise<MobileScheduleDeleteInactiveResult> {
  const result = await post<unknown>('/v1/schedules/delete-inactive', {})
  if (
    !isRecord(result) ||
    typeof result.deleted !== 'number' ||
    !Number.isSafeInteger(result.deleted) ||
    result.deleted < 0
  )
    throw createError('protocol', message('errors.responseInvalid'))
  return { deleted: result.deleted }
}

export async function requestUpdateSchedule(
  post: GatewayJsonPoster,
  task: MobileScheduleEntry,
  action: 'pause' | 'resume' | 'delete',
): Promise<void> {
  const result = await post<unknown>(`/v1/schedules/${encodeURIComponent(task.id)}/${action}`, {
    expectedUpdatedAt: task.updatedAt ?? null,
  })
  if (!isRecord(result)) throw createError('protocol', message('errors.responseInvalid'))
  if (result.code === 'schedule_conflict')
    throw createError('schedule-conflict', message('schedule.conflict'), { code: result.code }, false)
  if (result.code === 'schedule_not_found')
    throw createError('schedule-not-found', message('schedule.notFound'), { code: result.code }, false)
  if (result.code !== undefined) throw createError('protocol', message('errors.responseInvalid'))
}

export async function fetchScheduleView(post: GatewayJsonPoster, id: string): Promise<MobileScheduleEntry> {
  const result = await post<unknown>(`/v1/schedules/${encodeURIComponent(id)}/view`, {})
  if (!isRecord(result)) throw createError('protocol', message('errors.responseInvalid'))
  if (result.code === 'schedule_not_found')
    throw createError('schedule-not-found', message('schedule.notFound'), { code: result.code }, false)
  if (!isScheduleEntry(result)) throw createError('protocol', message('errors.responseInvalid'))
  return result
}

export async function fetchScheduleHistory(
  post: GatewayJsonPoster,
  id: string,
  request: { limit: number; before?: string },
): Promise<MobileScheduleHistoryPage> {
  const result = await post<unknown>(`/v1/schedules/${encodeURIComponent(id)}/history`, {
    request: {
      limit: request.limit,
      ...(request.before === undefined ? {} : { before: request.before }),
    },
  })
  if (!isRecord(result)) throw createError('protocol', message('errors.responseInvalid'))
  if (result.code === 'schedule_not_found')
    throw createError('schedule-not-found', message('schedule.notFound'), { code: result.code }, false)
  if (result.code === 'delivery_cursor_not_found')
    throw createError('schedule-conflict', message('schedule.deliveryUnavailable'), { code: result.code }, false)
  if (!isScheduleHistoryPage(result)) throw createError('protocol', message('errors.responseInvalid'))
  return result
}

export async function requestRunSchedule(post: GatewayJsonPoster, id: string): Promise<MobileScheduleEntry> {
  const result = await post<unknown>(`/v1/schedules/${encodeURIComponent(id)}/run`, {})
  if (!isRecord(result)) throw createError('protocol', message('errors.responseInvalid'))
  if (result.code === 'schedule_not_found')
    throw createError('schedule-not-found', message('schedule.notFound'), { code: result.code }, false)
  if (result.code === 'schedule_execution_pending')
    throw createError('schedule-conflict', message('schedule.runExecutionPending'), { code: result.code }, false)
  if (!isScheduleEntry(result)) throw createError('protocol', message('errors.responseInvalid'))
  return result
}

export async function requestEditSchedule(
  post: GatewayJsonPoster,
  id: string,
  patch: MobileSchedulePatch,
  expectedUpdatedAt: string | null,
): Promise<MobileScheduleEntry> {
  let result: unknown
  try {
    result = await post<unknown>(`/v1/schedules/${encodeURIComponent(id)}/edit`, {
      expectedUpdatedAt,
      patch,
    })
  } catch (error) {
    rethrowUnsupportedSchedule(error, 'schedule.detailEditUnsupported')
  }
  if (!isRecord(result)) throw createError('protocol', message('errors.responseInvalid'))
  if (result.code === 'schedule_conflict')
    throw createError('schedule-conflict', message('schedule.conflict'), { code: result.code }, false)
  if (result.code === 'schedule_not_found')
    throw createError('schedule-not-found', message('schedule.notFound'), { code: result.code }, false)
  if (!isScheduleEntry(result)) throw createError('protocol', message('errors.responseInvalid'))
  return result
}

export async function fetchSessionGoal(
  post: GatewayJsonPoster,
  sessionId: string,
): Promise<{ goal: MobileGoalView | null }> {
  const result = await post<unknown>(`/v1/sessions/${encodeURIComponent(sessionId)}/goal/read`, {})
  if (!isRecord(result) || (result.goal !== null && !isGoalView(result.goal)))
    throw createError('protocol', message('errors.responseInvalid'))
  return { goal: result.goal }
}

export async function requestCreateGoal(
  post: GatewayJsonPoster,
  sessionId: string,
  objective: string,
): Promise<{ ref: MobileGoalRef }> {
  const result = await post<unknown>(`/v1/sessions/${encodeURIComponent(sessionId)}/goal/create`, { objective })
  if (!isRecord(result) || !isGoalRef(result.ref)) throw createError('protocol', message('errors.responseInvalid'))
  return { ref: result.ref }
}

export async function requestMutateGoal(
  post: GatewayJsonPoster,
  sessionId: string,
  action: 'edit' | 'pause' | 'resume' | 'clear',
  ref: MobileGoalRef,
  input: { objective?: string } = {},
): Promise<MobileGoalView | MobileGoalRef> {
  const result = await post<unknown>(`/v1/sessions/${encodeURIComponent(sessionId)}/goal/${action}`, {
    ref,
    ...input,
  })
  if (isGoalView(result)) return result
  if (isRecord(result) && !('phase' in result) && isGoalRef(result)) return result
  throw createError('protocol', message('errors.responseInvalid'))
}

export async function fetchAccountProfile(post: GatewayJsonPoster): Promise<MobileAccountProfile | null> {
  const result = await post<unknown>('/v1/account/profile', { client: accountClientMetadata() })
  if (result === null) return null
  if (!isAccountProfile(result)) throw createError('protocol', message('errors.responseInvalid'))
  return { avatarUrl: result.avatarUrl ?? null, contact: result.contact, name: result.name }
}

export async function fetchAccountBalance(post: GatewayJsonPoster): Promise<MobileAccountBalance | null> {
  const result = await post<unknown>('/v1/account/balance', { client: accountClientMetadata() })
  if (result === null) return null
  if (!isRecord(result) || !Array.isArray(result.wallets) || !result.wallets.every(isAccountWallet))
    throw createError('protocol', message('errors.responseInvalid'))
  return {
    bonusWallets: Array.isArray(result.bonusWallets) ? result.bonusWallets.filter(isAccountWallet) : [],
    wallets: result.wallets,
  }
}

export async function fetchSessionCommands(
  post: GatewayJsonPoster,
  sessionId: string,
): Promise<MobileCommandDescriptor[]> {
  const result = await post<unknown>(`/v1/sessions/${encodeURIComponent(sessionId)}/commands`, {})
  if (!isRecord(result) || !Array.isArray(result.items) || !result.items.every(isCommandDescriptor))
    throw createError('protocol', message('errors.responseInvalid'))
  return result.items
}

export async function fetchSessionSkills(post: GatewayJsonPoster, sessionId: string): Promise<MobileSkillDescriptor[]> {
  const result = await post<unknown>(`/v1/sessions/${encodeURIComponent(sessionId)}/skills`, {})
  if (!isRecord(result) || !Array.isArray(result.skills) || !result.skills.every(isSkillDescriptor))
    throw createError('protocol', message('errors.responseInvalid'))
  return result.skills
}

export async function fetchSessionReferences(
  post: GatewayJsonPoster,
  sessionId: string,
  query: string,
): Promise<MobileReferencePayload> {
  const result = await post<unknown>(`/v1/sessions/${encodeURIComponent(sessionId)}/references`, { query })
  if (
    !isRecord(result) ||
    !Array.isArray(result.files) ||
    !result.files.every(isReferenceFile) ||
    !Array.isArray(result.sessions) ||
    !result.sessions.every(isReferenceSession)
  )
    throw createError('protocol', message('errors.responseInvalid'))
  return { files: result.files, sessions: result.sessions }
}
