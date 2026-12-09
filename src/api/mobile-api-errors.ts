import { format, t as message } from '@/locale'
import { recordApiDiagnosticEvent } from '@/telemetry/crash-reporter'
import type { MobileGatewayFault } from '@/types/mobile'

export type MobileApiErrorKind =
  | 'network'
  | 'timeout'
  | 'credentials'
  | 'pairing-invalid'
  | 'session-not-found'
  | 'desktop-unavailable'
  | 'model-unavailable'
  | 'agent-preset-locked'
  | 'agent-preset-not-found'
  | 'agent-preset-invalid'
  | 'settings-rejected'
  | 'settings-conflict'
  | 'schedule-conflict'
  | 'schedule-not-found'
  | 'unsupported'
  | 'protocol'
  | 'http'
  | 'unknown'

export interface MobileApiDiagnostic {
  kind: MobileApiErrorKind
  code?: string
  status?: number
  rawMessage?: string
}

/** Carries stable Chinese UI text separately from gateway and network diagnostics. */
export class MobileApiError extends Error {
  readonly kind: MobileApiErrorKind
  readonly userMessage: string
  readonly diagnostic: MobileApiDiagnostic

  /**
   * @param kind - Stable category used for diagnostics and UI policy.
   * @param userMessage - Chinese text safe for direct user presentation.
   * @param diagnostic - Original gateway or network details for diagnostics.
   */
  constructor(kind: MobileApiErrorKind, userMessage: string, diagnostic: Omit<MobileApiDiagnostic, 'kind'> = {}) {
    super(userMessage)
    this.name = 'MobileApiError'
    this.kind = kind
    this.userMessage = userMessage
    this.diagnostic = { kind, ...diagnostic }
  }
}

/**
 * Returns safe Chinese UI text without exposing an unknown English exception.
 * @param error - Unknown failure received from a request or local operation.
 * @param fallback - Chinese text used when the failure is not recognized.
 * @returns Chinese text suitable for a user-facing error surface.
 */
export function mobileErrorMessage(error: unknown, fallback = message('errors.requestFailed')): string {
  if (error instanceof MobileApiError) return error.userMessage
  if (error instanceof Error && containsChinese(error.message)) return error.message
  return fallback
}

/** Builds the device-bound bearer value required by every authenticated Mobile Gateway route. */

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function readGatewayFault(value: unknown): MobileGatewayFault['error'] | undefined {
  if (!isRecord(value) || !isRecord(value.error)) return undefined
  const code = typeof value.error.code === 'string' ? value.error.code : undefined
  const message = typeof value.error.message === 'string' ? value.error.message : undefined
  return code !== undefined && message !== undefined ? { code, message } : undefined
}

/**
 * Gateway codes that mean this phone's credential (or the typed password) was refused.
 *
 * Only these, on a 401, count as `credentials`: that kind makes the app delete its
 * pairing. A 403 from Cloudflare or another proxy, or a 401 without a gateway
 * envelope, says nothing about the device token and must not sign the phone out.
 */
const CREDENTIAL_FAULT_CODES = new Set(['unauthorized', 'device-unauthorized', 'credentials'])

export function errorKind(code: string | undefined, status: number): MobileApiErrorKind {
  const normalized = code?.toLowerCase()
  if (status === 401 && normalized !== undefined && CREDENTIAL_FAULT_CODES.has(normalized)) return 'credentials'
  if (normalized === 'pairing-not-found') return 'pairing-invalid'
  if (normalized === 'session-not-found' || normalized === 'not-found') return 'session-not-found'
  if (normalized === 'model-unavailable') return 'model-unavailable'
  if (normalized === 'agent-preset-locked') return 'agent-preset-locked'
  if (normalized === 'agent-preset-not-found') return 'agent-preset-not-found'
  if (normalized === 'agent-preset-invalid') return 'agent-preset-invalid'
  if (normalized === 'settings-rejected') return 'settings-rejected'
  if (normalized === 'settings-conflict') return 'settings-conflict'
  if (status === 404) return 'session-not-found'
  // The desktop answered and refused: not an outage, so it is not retried as one.
  if (normalized === 'upstream-rejected') return 'http'
  if (normalized === 'upstream-unavailable' || status === 502 || status === 503 || status === 504)
    return 'desktop-unavailable'
  if (normalized === 'bad-request' || (status >= 400 && status < 500)) return 'http'
  return status >= 400 ? 'http' : 'unknown'
}

export function userMessage(
  kind: MobileApiErrorKind,
  code: string | undefined,
  status: number,
  raw: string | undefined,
): string {
  if (raw !== undefined && containsChinese(raw)) return raw
  if (kind === 'credentials') return message('errors.credentials')
  if (kind === 'pairing-invalid') return message('errors.pairingInvalid')
  if (kind === 'session-not-found') return message('errors.notFound')
  if (kind === 'model-unavailable') return message('errors.modelUnavailable')
  if (kind === 'agent-preset-locked') return message('errors.agentModeLocked')
  if (kind === 'agent-preset-not-found') return message('errors.agentPresetNotFound')
  if (kind === 'agent-preset-invalid') return message('errors.agentPresetLocked')
  if (kind === 'settings-rejected') return message('errors.settingsRejected')
  if (kind === 'settings-conflict') return message('errors.settingsConflict')
  if (kind === 'desktop-unavailable') return message('errors.desktopUnavailable')
  if (code === 'bad-request') return message('errors.requestInvalid')
  return format('errors.httpFailed', { status })
}

export function createError(
  kind: MobileApiErrorKind,
  message: string,
  diagnostic: Omit<MobileApiDiagnostic, 'kind'> = {},
  report = true,
): MobileApiError {
  const error = new MobileApiError(kind, message, diagnostic)
  if (report) {
    recordApiDiagnosticEvent({
      kind,
      message: diagnostic.rawMessage ?? message,
      code: diagnostic.code,
      status: diagnostic.status,
    })
    console.warn('[mobile-api]', error.diagnostic)
  }
  return error
}

export function rawMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function containsChinese(value: string): boolean {
  return /[\u3400-\u9fff]/u.test(value)
}
