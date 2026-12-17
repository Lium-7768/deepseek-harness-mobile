import { t as message } from '@/locale'
import type { MobilePairingQrPayload } from '@/types/mobile'

export type ParsedConnectClipboard =
  | { readonly kind: 'empty' }
  | { readonly kind: 'pairing'; readonly payload: MobilePairingQrPayload }
  | { readonly gatewayUrl: string; readonly kind: 'url'; readonly password?: string }

/**
 * Validates a serialized version-1 mobile pairing QR JSON payload.
 *
 * @param data - Raw QR or clipboard JSON string.
 * @returns Validated pairing payload with normalized gateway URL.
 */
export function parsePairingQrPayload(data: string): MobilePairingQrPayload {
  let value: unknown
  try {
    value = JSON.parse(data)
  } catch {
    throw new Error(message('scan.invalidCode'))
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(message('scan.invalidCode'))
  }
  const payload = value as Record<string, unknown>
  if (
    payload.version !== 1 ||
    typeof payload.gatewayUrl !== 'string' ||
    typeof payload.pairingId !== 'string' ||
    typeof payload.pairingSecret !== 'string' ||
    typeof payload.expiresAt !== 'string' ||
    payload.gatewayUrl === '' ||
    payload.pairingId === '' ||
    payload.pairingSecret === ''
  ) {
    throw new Error(message('scan.invalidCode'))
  }
  let url: URL
  try {
    url = new URL(payload.gatewayUrl)
  } catch {
    throw new Error(message('scan.invalidGateway'))
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(message('scan.invalidGateway'))
  }
  return {
    expiresAt: payload.expiresAt,
    gatewayUrl: url.toString().replace(/\/$/, ''),
    pairingId: payload.pairingId,
    pairingSecret: payload.pairingSecret,
    version: 1,
  }
}

/**
 * Parses clipboard text copied from a desktop pairing modal, chat message, or tunnel output into
 * either a one-time pairing payload, a gateway URL (with optional password), or empty.
 *
 * @param raw - Raw clipboard string.
 * @returns Structured clipboard recognition result.
 */
export function parseConnectClipboard(raw: string): ParsedConnectClipboard {
  const trimmed = raw.trim()
  if (trimmed === '') return { kind: 'empty' }

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      return { kind: 'pairing', payload: parsePairingQrPayload(trimmed) }
    } catch {
      // Fall through to URL extraction if the JSON is not a v1 pairing payload.
    }
  }

  const urlMatch = /https?:\/\/[^\s"'<>]+/i.exec(trimmed)
  if (!urlMatch) return { kind: 'empty' }
  let normalizedUrl: string
  try {
    const parsed = new URL(urlMatch[0])
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return { kind: 'empty' }
    normalizedUrl = `${parsed.protocol}//${parsed.host}${parsed.pathname}`.replace(/\/+$/, '')
  } catch {
    return { kind: 'empty' }
  }

  const remainder = trimmed.replace(urlMatch[0], ' ').trim()
  const labeledPassword = /(?:密码|口令|password|passcode|token)\s*[:：=]?\s*([^\s,;，；]+)/i.exec(remainder)?.[1]
  if (labeledPassword && labeledPassword.length >= 4) {
    return { gatewayUrl: normalizedUrl, kind: 'url', password: labeledPassword }
  }
  const tokens = remainder.split(/\s+/).filter(Boolean)
  if (tokens.length === 1 && tokens[0] !== undefined && tokens[0].length >= 4 && !tokens[0].includes('://')) {
    return { gatewayUrl: normalizedUrl, kind: 'url', password: tokens[0] }
  }
  return { gatewayUrl: normalizedUrl, kind: 'url' }
}
