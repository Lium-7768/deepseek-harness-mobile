export type TelemetryEventKind = 'crash' | 'api-error'

export interface TelemetryDiagnosticEvent {
  readonly id: string
  readonly kind: TelemetryEventKind
  readonly timestamp: string
  readonly name: string
  readonly message: string
  readonly code?: string
  readonly status?: number
  readonly componentStack?: string
}

export type TelemetrySink = (event: TelemetryDiagnosticEvent) => void

const MAX_RING_EVENTS = 50
const MAX_TEXT_CHARS = 600

let sequence = 0
let ringBuffer: TelemetryDiagnosticEvent[] = []
let externalSink: TelemetrySink | undefined
const listeners = new Set<() => void>()

/**
 * Redacts bearer credentials, pairing links, and secret query parameters before storing
 * or exporting diagnostic messages.
 */
export function redactDiagnosticText(raw: string): string {
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/dsh:\/\/pair\?[^\s"']+/gi, 'dsh://pair?[REDACTED]')
    .replace(/([?&](?:token|accessToken|activationToken|password|secret)=)[^&\s"']+/gi, '$1[REDACTED]')
    .slice(0, MAX_TEXT_CHARS)
}

function appendEvent(event: TelemetryDiagnosticEvent): TelemetryDiagnosticEvent {
  ringBuffer = [...ringBuffer.slice(-(MAX_RING_EVENTS - 1)), event]
  for (const listener of listeners) listener()
  if (externalSink !== undefined) {
    try {
      externalSink(event)
    } catch {
      // A faulty external telemetry sink must never cascade into user flows.
    }
  }
  return event
}

/** Records an unhandled React render boundary crash into the redacted ring buffer. */
export function recordCrashEvent(error: unknown, componentStack?: string | null): TelemetryDiagnosticEvent {
  sequence += 1
  const name = error instanceof Error && error.name ? error.name : 'RenderError'
  const rawMsg = error instanceof Error ? error.message : String(error)
  return appendEvent({
    id: `diag-${Date.now()}-${sequence}`,
    kind: 'crash',
    timestamp: new Date().toISOString(),
    name: redactDiagnosticText(name),
    message: redactDiagnosticText(rawMsg),
    ...(typeof componentStack === 'string' && componentStack.trim() !== ''
      ? { componentStack: redactDiagnosticText(componentStack.trim()) }
      : {}),
  })
}

/** Records a reportable Mobile Gateway / transport error into the redacted ring buffer. */
export function recordApiDiagnosticEvent(input: {
  readonly kind: string
  readonly message: string
  readonly code?: string
  readonly status?: number
}): TelemetryDiagnosticEvent {
  sequence += 1
  return appendEvent({
    id: `diag-${Date.now()}-${sequence}`,
    kind: 'api-error',
    timestamp: new Date().toISOString(),
    name: redactDiagnosticText(input.kind),
    message: redactDiagnosticText(input.message),
    ...(input.code !== undefined ? { code: redactDiagnosticText(input.code) } : {}),
    ...(input.status !== undefined ? { status: input.status } : {}),
  })
}

/** Returns an immutable snapshot of recent redacted diagnostic events (oldest to newest). */
export function getDiagnosticEvents(): readonly TelemetryDiagnosticEvent[] {
  return ringBuffer
}

/** Subscribes to diagnostic ring-buffer changes (`useSyncExternalStore`-compatible). */
export function subscribeDiagnostics(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Clears all retained diagnostic events from memory. */
export function clearDiagnosticEvents(): void {
  if (ringBuffer.length === 0) return
  ringBuffer = []
  for (const listener of listeners) listener()
}

/** Installs or removes an optional external crash/telemetry sink (zero third-party tracking by default). */
export function setTelemetrySink(sink: TelemetrySink | undefined): void {
  externalSink = sink
}

/** Formats a redacted JSON diagnostic bundle safe for clipboard export and issue reports. */
export function formatDiagnosticBundle(meta: { readonly platform: string; readonly appVersion?: string }): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      platform: meta.platform,
      appVersion: meta.appVersion ?? '0.1.0',
      count: ringBuffer.length,
      events: ringBuffer,
    },
    null,
    2,
  )
}
