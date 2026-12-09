import { useConnectionStore } from '@/state/connection'
import { useMobileSyncStore } from '@/state/mobile-sync'
import type { MobileSyncStatus } from '@/types/mobile'
import { focusManager, onlineManager } from '@tanstack/react-query'
import { useEffect } from 'react'
import { AppState, Platform, type AppStateStatus } from 'react-native'

export interface QueryTransportState {
  readonly hasConnection: boolean
  readonly hasEverConnected: boolean
  readonly manualSyncing: boolean
  readonly syncStatus: MobileSyncStatus
}

/**
 * Determines whether TanStack Query should treat the gateway transport as online.
 *
 * Cold boot, unpaired screens, and explicit manual syncs stay online so initial probes
 * never stall. Once an SSE session has connected (`hasEverConnected`), a drop to
 * `disconnected` pauses background retries until the stream enters `connecting`/`connected`.
 */
export function isQueryTransportOnline(input: QueryTransportState): boolean {
  if (!input.hasConnection || !input.hasEverConnected || input.manualSyncing) return true
  return input.syncStatus !== 'disconnected'
}

/** Connects React Native `AppState` and `MobileSync` reachability to TanStack Query `focusManager` and `onlineManager`. */
export function useNativeQueryFocus(): void {
  const hasConnection = useConnectionStore((state) => Boolean(state.connection))
  const syncStatus = useMobileSyncStore((state) => state.status)
  const hasEverConnected = useMobileSyncStore((state) => state.lastEventAt !== undefined)
  const manualSyncing = useMobileSyncStore((state) => state.syncing)

  useEffect(() => {
    if (Platform.OS === 'web') return
    const sync = (status: AppStateStatus): void => {
      focusManager.setFocused(status === 'active')
    }
    sync(AppState.currentState)
    const subscription = AppState.addEventListener('change', sync)
    return () => subscription.remove()
  }, [])

  useEffect(() => {
    onlineManager.setOnline(isQueryTransportOnline({ hasConnection, hasEverConnected, manualSyncing, syncStatus }))
    return () => {
      onlineManager.setOnline(true)
    }
  }, [hasConnection, hasEverConnected, manualSyncing, syncStatus])
}
