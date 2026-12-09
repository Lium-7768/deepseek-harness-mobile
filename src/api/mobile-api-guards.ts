import appConfig from '../../app.json'
import type {
  MobileAccountWallet,
  MobileCommandDescriptor,
  MobilePairingCredential,
  MobileReferenceFileCandidate,
  MobileReferenceSessionCandidate,
  MobileScheduleDeliveryReceipt,
  MobileScheduleDeliveryRecord,
  MobileScheduleEntry,
  MobileScheduleHistoryPage,
  MobileSkillDescriptor,
} from '@/types/mobile'

export interface GatewayEnvelope<T> {
  contractVersion: 1
  data: T
}

export function isPairingCredential(value: unknown): value is MobilePairingCredential {
  return (
    isRecord(value) &&
    typeof value.deviceId === 'string' &&
    value.deviceId !== '' &&
    typeof value.accessToken === 'string' &&
    value.accessToken !== ''
  )
}

export function isGatewayEnvelope<T>(value: unknown): value is GatewayEnvelope<T> {
  if (!isRecord(value) || value.contractVersion !== 1) return false
  return 'data' in value
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Client metadata the account reads require; the gateway validates it again. */
export function accountClientMetadata(): { version: string; locale: string; timezoneOffsetSeconds: number } {
  return {
    locale: Intl.DateTimeFormat().resolvedOptions().locale,
    // `getTimezoneOffset` counts minutes west of UTC; the Host expects the same sign.
    timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
    version: appConfig.expo.version,
  }
}

export function isAccountWallet(value: unknown): value is MobileAccountWallet {
  return (
    isRecord(value) &&
    (value.currency === 'CNY' || value.currency === 'USD') &&
    typeof value.balance === 'string' &&
    value.balance.trim() !== ''
  )
}

export function isAccountProfile(value: unknown): value is {
  avatarUrl?: string | null
  contact: string | null
  name: string | null
} {
  return (
    isRecord(value) &&
    (value.name === null || typeof value.name === 'string') &&
    (value.contact === null || typeof value.contact === 'string') &&
    (value.avatarUrl === undefined || value.avatarUrl === null || typeof value.avatarUrl === 'string')
  )
}

/** One slash command the Host advertises; only `name` is required to send it. */
export function isSkillDescriptor(value: unknown): value is MobileSkillDescriptor {
  return (
    isRecord(value) &&
    typeof value.name === 'string' &&
    value.name.trim() !== '' &&
    value.name.startsWith('/') === false &&
    typeof value.description === 'string' &&
    typeof value.modelInvocable === 'boolean'
  )
}

export function isReferenceFile(value: unknown): value is MobileReferenceFileCandidate {
  return (
    isRecord(value) &&
    typeof value.path === 'string' &&
    value.path !== '' &&
    (value.kind === 'file' || value.kind === 'directory')
  )
}

export function isReferenceSession(value: unknown): value is MobileReferenceSessionCandidate {
  return (
    isRecord(value) &&
    typeof value.sessionId === 'string' &&
    value.sessionId !== '' &&
    typeof value.label === 'string' &&
    typeof value.mention === 'string' &&
    value.mention !== '' &&
    typeof value.sameWorkspace === 'boolean' &&
    typeof value.createdAt === 'number'
  )
}

export function isCommandDescriptor(value: unknown): value is MobileCommandDescriptor {
  return (
    isRecord(value) &&
    typeof value.name === 'string' &&
    value.name.trim() !== '' &&
    value.name.startsWith('/') === false &&
    typeof value.description === 'string'
  )
}

function isScheduleDeliveryReceipt(value: unknown): value is MobileScheduleDeliveryReceipt {
  return (
    isRecord(value) &&
    typeof value.scheduledAt === 'string' &&
    typeof value.deliveredAt === 'string' &&
    typeof value.messageId === 'string' &&
    value.messageId.trim() !== '' &&
    typeof value.targetSessionId === 'string' &&
    value.targetSessionId.trim() !== ''
  )
}

function isScheduleDeliveryRecord(value: unknown): value is MobileScheduleDeliveryRecord {
  return (
    isScheduleDeliveryReceipt(value) &&
    isRecord(value) &&
    (value.prompt === undefined || typeof value.prompt === 'string')
  )
}

export function isScheduleHistoryPage(value: unknown): value is MobileScheduleHistoryPage {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    value.id.trim() !== '' &&
    Array.isArray(value.records) &&
    value.records.every(isScheduleDeliveryRecord) &&
    typeof value.earlierRecordsUnavailable === 'boolean' &&
    typeof value.earlierRecordsPruned === 'boolean' &&
    isRecord(value.retention) &&
    typeof value.retention.days === 'number' &&
    typeof value.retention.records === 'number' &&
    (value.nextBefore === undefined || typeof value.nextBefore === 'string')
  )
}

export function isScheduleEntry(value: unknown): value is MobileScheduleEntry {
  if (!isRecord(value) || !isRecord(value.target)) return false
  return (
    typeof value.id === 'string' &&
    value.id.trim() !== '' &&
    (value.kind === undefined ||
      value.kind === 'after' ||
      value.kind === 'at' ||
      value.kind === 'every' ||
      value.kind === 'daily' ||
      value.kind === 'weekly' ||
      value.kind === 'cron' ||
      value.kind === 'rrule') &&
    typeof value.title === 'string' &&
    typeof value.prompt === 'string' &&
    typeof value.scheduledAt === 'string' &&
    (value.createdAt === undefined || typeof value.createdAt === 'string') &&
    (value.updatedAt === undefined || typeof value.updatedAt === 'string') &&
    (value.time === undefined || typeof value.time === 'string') &&
    (value.timeZone === undefined || typeof value.timeZone === 'string') &&
    (value.weekdays === undefined ||
      (Array.isArray(value.weekdays) && value.weekdays.every((day) => typeof day === 'number'))) &&
    (value.everySeconds === undefined || typeof value.everySeconds === 'number') &&
    (value.afterSeconds === undefined || typeof value.afterSeconds === 'number') &&
    (value.expression === undefined || typeof value.expression === 'string') &&
    (value.rrule === undefined || typeof value.rrule === 'string') &&
    (value.executionActive === undefined || typeof value.executionActive === 'boolean') &&
    (value.deliveryFloorEndsAt === undefined || typeof value.deliveryFloorEndsAt === 'string') &&
    (value.lastDelivery === undefined || isScheduleDeliveryReceipt(value.lastDelivery)) &&
    (value.status === 'active' || value.status === 'paused' || value.status === 'ended') &&
    (value.target.kind === 'new' ||
      ((value.target.kind === 'session' || value.target.kind === 'new_once') &&
        typeof value.target.sessionId === 'string' &&
        value.target.sessionId.trim() !== ''))
  )
}
