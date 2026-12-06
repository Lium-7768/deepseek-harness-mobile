export class MobileEventStreamError extends Error {
  /**
   * @param status - HTTP status of the refused stream.
   * @param code - Gateway fault code from the response body, when it carried one.
   */
  constructor(
    readonly status: number,
    readonly code?: string,
  ) {
    super('Mobile event stream failed with HTTP ' + status + '.')
    this.name = 'MobileEventStreamError'
  }
}

/** Codes the gateway answers with when the device credential itself was refused. */
const DEVICE_CREDENTIAL_CODES = new Set(['unauthorized', 'device-unauthorized'])

/**
 * Whether a refused stream means the pairing is gone.
 *
 * Only a gateway 401 naming the credential counts. A proxy's 403 or a bare 401 (a
 * captive portal, an access gateway in front of the tunnel) is retried instead, so a
 * network hiccup does not delete a pairing the desktop still honours.
 */
export function requiresRePair(error: unknown): boolean {
  return (
    error instanceof MobileEventStreamError &&
    error.status === 401 &&
    error.code !== undefined &&
    DEVICE_CREDENTIAL_CODES.has(error.code)
  )
}
