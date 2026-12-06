import { describe, expect, it } from 'vitest'
import { MobileEventStreamError, requiresRePair } from '@/sync/errors'

describe('mobile event stream authentication recovery', () => {
  it('requires a new pairing only for unauthorized stream responses', () => {
    expect(requiresRePair(new MobileEventStreamError(401, 'unauthorized'))).toBe(true)
    expect(requiresRePair(new MobileEventStreamError(401, 'device-unauthorized'))).toBe(true)
    // A proxy or access gateway in front of the tunnel must not delete the pairing.
    expect(requiresRePair(new MobileEventStreamError(401))).toBe(false)
    expect(requiresRePair(new MobileEventStreamError(403))).toBe(false)
    expect(requiresRePair(new MobileEventStreamError(403, 'forbidden'))).toBe(false)
    expect(requiresRePair(new MobileEventStreamError(500))).toBe(false)
    expect(requiresRePair(new Error('network failure'))).toBe(false)
  })
})
