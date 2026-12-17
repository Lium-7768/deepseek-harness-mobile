import { useKeepAwakePreferenceStore } from '@/state/keep-awake-preference'
import { useEffect } from 'react'

const STREAMING_KEEP_AWAKE_TAG = 'dsh-session-streaming'

export interface KeepAwakeDriver {
  activate: (tag: string) => Promise<void>
  deactivate: (tag: string) => Promise<void>
}

/** Pure policy check: whether the screen idle timer should be suppressed right now. */
export function shouldHoldStreamingKeepAwake(options: {
  readonly preferenceEnabled: boolean
  readonly running: boolean
}): boolean {
  return options.preferenceEnabled && options.running
}

async function defaultActivate(tag: string): Promise<void> {
  const mod = await import('expo-keep-awake')
  await mod.activateKeepAwakeAsync(tag)
}

async function defaultDeactivate(tag: string): Promise<void> {
  const mod = await import('expo-keep-awake')
  await mod.deactivateKeepAwake(tag)
}

/**
 * Holds the iOS/Android idle timer awake only while the active foreground session
 * is running and the user preference is enabled, releasing immediately on settle or unmount.
 */
export function useStreamingKeepAwake(running: boolean, driver?: KeepAwakeDriver): void {
  const hydrated = useKeepAwakePreferenceStore((s) => s.hydrated)
  const hydrate = useKeepAwakePreferenceStore((s) => s.hydrate)
  const keepAwakeWhileRunning = useKeepAwakePreferenceStore((s) => s.keepAwakeWhileRunning)

  useEffect(() => {
    if (!hydrated) void hydrate()
  }, [hydrate, hydrated])

  const active = shouldHoldStreamingKeepAwake({ preferenceEnabled: keepAwakeWhileRunning, running })

  useEffect(() => {
    if (!active) return undefined
    const activate = driver?.activate ?? defaultActivate
    const deactivate = driver?.deactivate ?? defaultDeactivate
    void activate(STREAMING_KEEP_AWAKE_TAG).catch(() => undefined)
    return () => {
      void deactivate(STREAMING_KEEP_AWAKE_TAG).catch(() => undefined)
    }
  }, [active, driver])
}
