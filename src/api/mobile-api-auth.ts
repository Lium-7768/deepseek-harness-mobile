import { t as message } from '@/locale'
import type { MobileConnection, MobilePairingCredential, MobilePairingQrPayload } from '@/types/mobile'
import { createError, errorKind, readGatewayFault, userMessage } from './mobile-api-errors'
import { isGatewayEnvelope, isPairingCredential } from './mobile-api-guards'
import { normalizeGatewayUrl } from './mobile-api-url'
import { RequestCancelledError, RequestTimeoutError, requestJson, type RequestOptions } from './request'

/** How far the phone's clock may trail or lead the desktop before a QR code is refused locally. */
const PAIRING_CLOCK_SKEW_MS = 10 * 60 * 1_000

/** Exchanges a desktop-issued short-lived QR payload for one durable mobile device credential. */
export async function redeemMobilePairing(
  payload: MobilePairingQrPayload,
  options: RequestOptions = {},
): Promise<MobileConnection> {
  const gatewayUrl = normalizeGatewayUrl(payload.gatewayUrl, message('errors.qrGatewayInvalid'))
  const expiresAt = Date.parse(payload.expiresAt)
  // The desktop decides whether a code is still valid. The phone's clock may be off by
  // minutes, so it rejects locally only a code that is clearly stale on any clock.
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now() - PAIRING_CLOCK_SKEW_MS)
    throw createError('pairing-invalid', message('errors.pairingExpired'), {}, false)
  let result: Awaited<ReturnType<typeof requestJson>>
  try {
    result = await requestJson(
      `${gatewayUrl}/v1/pairing/redeem`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pairingId: payload.pairingId, pairingSecret: payload.pairingSecret }),
      },
      options,
    )
  } catch (error) {
    if (error instanceof RequestCancelledError) throw error
    if (error instanceof RequestTimeoutError) throw createError('timeout', message('errors.requestTimeout'), {}, false)
    throw createError('network', message('errors.pairingUnreachable'), {}, false)
  }
  const { response, decoded, decodeError } = result
  if (decodeError !== undefined && response.ok)
    throw createError('protocol', message('errors.pairingResponseInvalid'), { status: response.status }, false)
  if (!response.ok) {
    const fault = readGatewayFault(decoded)
    const code = fault?.code
    const kind = errorKind(code, response.status)
    throw createError(kind, userMessage(kind, code, response.status, fault?.message), {
      code,
      status: response.status,
      rawMessage: fault?.message,
    })
  }
  if (!isGatewayEnvelope<MobilePairingCredential>(decoded) || !isPairingCredential(decoded.data))
    throw createError('protocol', message('errors.pairingResponseInvalid'), { status: response.status })
  return { gatewayUrl, deviceId: decoded.data.deviceId, accessToken: decoded.data.accessToken }
}

/**
 * One desktop-published address plus the password that address accepts.
 *
 * Typed entry is the primary way in: the desktop shows a public address and a
 * password, and the user types both. It needs no camera and survives a desktop
 * restart that rotates the address.
 */
export interface MobilePasswordLogin {
  /** Public base URL the desktop published, without a trailing slash. */
  gatewayUrl: string
  /** Password the desktop is currently accepting. */
  password: string
}

/**
 * Exchanges a typed address and password for one durable mobile device credential.
 *
 * The gateway answers with the same `{ deviceId, accessToken }` envelope a
 * redeemed pairing returns, so the stored connection is identical either way.
 *
 * @param login - Desktop address and password as typed by the user.
 * @returns The stored connection shape, including the normalized gateway URL.
 */
export async function authenticateMobilePassword(
  login: MobilePasswordLogin,
  options: RequestOptions = {},
): Promise<MobileConnection> {
  const gatewayUrl = normalizeGatewayUrl(login.gatewayUrl, message('errors.addressInvalid'))
  const password = login.password.trim()
  if (password === '') throw createError('credentials', message('errors.passwordRequired'), {}, false)
  let result: Awaited<ReturnType<typeof requestJson>>
  try {
    result = await requestJson(
      `${gatewayUrl}/v1/auth`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ password }),
      },
      options,
    )
  } catch (error) {
    if (error instanceof RequestCancelledError) throw error
    if (error instanceof RequestTimeoutError) throw createError('timeout', message('errors.requestTimeout'), {}, false)
    throw createError(
      'network',
      message(gatewayUrl.startsWith('http:') ? 'errors.addressBlockedCleartext' : 'errors.addressUnreachable'),
      {},
      false,
    )
  }
  const { response, decoded, decodeError } = result
  if (decodeError !== undefined && response.ok)
    throw createError('protocol', message('errors.loginResponseInvalid'), { status: response.status }, false)
  if (!response.ok) {
    const fault = readGatewayFault(decoded)
    const code = fault?.code
    const kind = errorKind(code, response.status)
    // Never report this failure: a gateway that echoes the rejected password in
    // its fault message would otherwise write that password to the device log.
    throw createError(
      kind,
      userMessage(kind, code, response.status, fault?.message),
      { code, status: response.status, rawMessage: fault?.code === undefined ? undefined : fault.message },
      false,
    )
  }
  if (!isGatewayEnvelope<MobilePairingCredential>(decoded) || !isPairingCredential(decoded.data))
    throw createError('protocol', message('errors.loginResponseInvalid'), { status: response.status }, false)
  return { gatewayUrl, deviceId: decoded.data.deviceId, accessToken: decoded.data.accessToken }
}
