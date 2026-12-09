import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearDiagnosticEvents,
  formatDiagnosticBundle,
  getDiagnosticEvents,
  recordApiDiagnosticEvent,
  recordCrashEvent,
  redactDiagnosticText,
  setTelemetrySink,
  subscribeDiagnostics,
} from '@/telemetry/crash-reporter'

describe('telemetry crash & diagnostic reporter', () => {
  beforeEach(() => {
    clearDiagnosticEvents()
    setTelemetrySink(undefined)
  })

  it('redacts bearer credentials, pairing links, and query secrets', () => {
    const raw =
      'Failed with Bearer dev_123.secret_tok_456 on dsh://pair?gateway=https%3A%2F%2Fa.b&token=xyz and https://host/api?accessToken=abc&ok=1'
    const sanitized = redactDiagnosticText(raw)
    expect(sanitized).not.toContain('secret_tok_456')
    expect(sanitized).not.toContain('token=xyz')
    expect(sanitized).not.toContain('accessToken=abc')
    expect(sanitized).toContain('Bearer [REDACTED]')
    expect(sanitized).toContain('dsh://pair?[REDACTED]')
    expect(sanitized).toContain('?accessToken=[REDACTED]&ok=1')
  })

  it('records crash and api-error events in a bounded ring buffer and notifies subscribers + sink', () => {
    const listener = vi.fn()
    const sink = vi.fn()
    const unsubscribe = subscribeDiagnostics(listener)
    setTelemetrySink(sink)

    recordCrashEvent(new TypeError('Cannot read property x with Bearer topsecret'), 'in SessionScreen')
    for (let i = 0; i < 55; i += 1) {
      recordApiDiagnosticEvent({ kind: 'http', message: `HTTP failure ${i}`, status: 502 })
    }

    const events = getDiagnosticEvents()
    expect(events).toHaveLength(50)
    expect(events[49]?.message).toBe('HTTP failure 54')
    expect(sink).toHaveBeenCalledTimes(56)
    expect(sink.mock.calls[0]?.[0]?.message).toContain('Bearer [REDACTED]')
    expect(listener).toHaveBeenCalledTimes(56)

    const bundle = JSON.parse(formatDiagnosticBundle({ platform: 'ios', appVersion: '0.1.0' })) as {
      count: number
      platform: string
    }
    expect(bundle.count).toBe(50)
    expect(bundle.platform).toBe('ios')

    unsubscribe()
    clearDiagnosticEvents()
    expect(getDiagnosticEvents()).toHaveLength(0)
  })
})
