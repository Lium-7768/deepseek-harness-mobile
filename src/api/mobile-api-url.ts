import { t as message } from '@/locale'
import type { MobileConnection } from '@/types/mobile'
import { createError, rawMessage } from './mobile-api-errors'

export function mobileAuthorization(connection: Pick<MobileConnection, 'deviceId' | 'accessToken'>): string {
  return `Bearer ${connection.deviceId}.${connection.accessToken}`
}

/**
 * Whether a host is only reachable on this network: loopback, a private or
 * link-local address, or carrier-grade NAT (Tailscale and similar).
 *
 * Plain http is accepted only for these. A public address must be https, because
 * the pairing secret, the password and every bearer token travel over it.
 *
 * @param hostname - `URL.hostname`, with or without IPv6 brackets.
 * @returns True for a host that is not on the public internet.
 */
export function isLocalNetworkHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase()
  if (host === 'localhost' || host.endsWith('.localhost')) return true
  if (host === '::1' || host.startsWith('fe80:') || /^f[cd][0-9a-f]{0,2}:/.test(host)) return true
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)
  if (v4 === null) return false
  const a = Number(v4[1])
  const b = Number(v4[2])
  if ([a, b, Number(v4[3]), Number(v4[4])].some((octet) => octet > 255)) return false
  return (
    a === 10 ||
    a === 127 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    (a === 100 && b >= 64 && b <= 127)
  )
}

/**
 * Validates a gateway address before any secret is sent to it.
 *
 * Keeps a path prefix (a gateway may live under one) but drops credentials, the
 * query and the fragment, which would otherwise corrupt every `${gatewayUrl}/v1/…`.
 *
 * @param raw - Address from the QR payload or the login form.
 * @param invalidText - Chinese text for an address that does not parse.
 * @returns The normalized base URL without a trailing slash.
 * @throws {MobileApiError} When the address is invalid or is public plain http.
 */
export function normalizeGatewayUrl(raw: string, invalidText: string): string {
  let parsed: URL
  try {
    parsed = new URL(raw.trim())
  } catch (error) {
    throw createError('protocol', invalidText, { rawMessage: rawMessage(error) }, false)
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')
    throw createError('protocol', invalidText, { rawMessage: `unsupported protocol ${parsed.protocol}` }, false)
  if (parsed.protocol === 'http:' && !isLocalNetworkHost(parsed.hostname))
    throw createError('protocol', message('errors.addressInsecure'), { rawMessage: 'public plain http' }, false)
  parsed.username = ''
  parsed.password = ''
  parsed.search = ''
  parsed.hash = ''
  return parsed.toString().replace(/\/$/, '')
}

/** Builds an authenticated streaming HTTP image source for `expo-image` (SDWebImage / Glide). */
export function buildRawAttachmentSource(
  connection: MobileConnection,
  sessionId: string,
  attachmentId: string,
): { uri: string; headers: Record<string, string>; cacheKey: string } {
  return {
    uri: `${connection.gatewayUrl}/v1/sessions/${encodeURIComponent(sessionId)}/attachments/${encodeURIComponent(attachmentId)}/raw`,
    headers: { authorization: mobileAuthorization(connection) },
    cacheKey: `dsh-att:${sessionId}:${attachmentId}`,
  }
}
