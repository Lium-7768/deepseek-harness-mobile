import { t as message } from '@/locale'
import type { MobileConnection } from '@/types/mobile'
import {
  createError,
  errorKind,
  type MobileApiError,
  rawMessage,
  readGatewayFault,
  userMessage,
} from './mobile-api-errors'
import { isGatewayEnvelope } from './mobile-api-guards'
import { mobileAuthorization } from './mobile-api-url'
import { RequestCancelledError, RequestTimeoutError, requestJson, type RequestOptions } from './request'

export async function postGatewayJson<T>(
  connection: MobileConnection,
  path: string,
  body: object,
  options: RequestOptions,
): Promise<T> {
  let result: Awaited<ReturnType<typeof requestJson>>
  try {
    result = await requestJson(
      `${connection.gatewayUrl}${path}`,
      {
        method: 'POST',
        headers: {
          authorization: mobileAuthorization(connection),
          'content-type': 'application/json',
        },
        body: JSON.stringify(body),
      },
      options,
    )
  } catch (error) {
    if (error instanceof RequestCancelledError) throw error
    if (error instanceof RequestTimeoutError) throw createError('timeout', message('errors.requestTimeout'), {}, false)
    throw createError('network', message('errors.network'), { rawMessage: rawMessage(error) })
  }
  const { response, decoded, decodeError } = result
  if (decodeError !== undefined && response.ok)
    throw createError('protocol', message('errors.responseInvalid'), { status: response.status })
  if (!response.ok) throw buildHttpError(response.status, decoded)
  if (!isGatewayEnvelope<T>(decoded))
    throw createError('protocol', message('errors.responseInvalid'), { status: response.status })
  return decoded.data
}

export function buildHttpError(status: number, decoded: unknown): MobileApiError {
  const fault = readGatewayFault(decoded)
  const code = fault?.code
  const raw = fault?.message
  const kind = errorKind(code, status)
  return createError(kind, userMessage(kind, code, status, raw), { code, status, rawMessage: raw })
}
