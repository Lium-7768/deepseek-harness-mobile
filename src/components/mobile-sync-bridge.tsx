import { MobileApi } from '@/api/mobile-api'
import { queryKeys } from '@/api/query-keys'
import { hydrateSessionBootstrap } from '@/features/session/session-bootstrap'
import { noteAppState, noteSessionList } from '@/state/completion-notices'
import { useConnectionStore } from '@/state/connection'
import { useMobileSyncStore } from '@/state/mobile-sync'
import { useSessionSelectionStore } from '@/state/session-selection'
import type { SessionListPayload } from '@/types/mobile'
import { startMobileSync } from '@/sync/runtime'
import { useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { fetch } from 'expo/fetch'
import { useEffect } from 'react'
import { AppState, type AppStateStatus } from 'react-native'

/** React owns foreground lifecycle; transport and cache projection are framework-independent. */
export function MobileSyncBridge(): null {
  const connection = useConnectionStore((state) => state.connection)
  const queryClient = useQueryClient()
  const generation = useMobileSyncStore((state) => state.generation)
  useEffect(() => {
    let stop: (() => void) | undefined
    let deltaAbort: AbortController | undefined
    let lastState: AppStateStatus = AppState.currentState
    const update = (resumedFromBackground = false): void => {
      stop?.()
      stop = undefined
      deltaAbort?.abort()
      deltaAbort = undefined
      if (!connection || AppState.currentState !== 'active') return
      stop = startMobileSync({
        connection,
        queryClient,
        fetchStream: fetch,
        setStatus: useMobileSyncStore.getState().setStatus,
        markEvent: useMobileSyncStore.getState().markEvent,
        getActiveSessionId: () => useSessionSelectionStore.getState().selectedSessionId,
        subscribeActiveSession: (listener) =>
          useSessionSelectionStore.subscribe((state, previous) => {
            if (state.selectedSessionId !== previous.selectedSessionId) listener(state.selectedSessionId)
          }),
        getActiveSubagent: () => useSessionSelectionStore.getState().activeSubagent,
        subscribeActiveSubagent: (listener) =>
          useSessionSelectionStore.subscribe((state, previous) => {
            if (state.activeSubagent !== previous.activeSubagent) listener(state.activeSubagent)
          }),
        onUnauthorized: () => {
          queryClient.clear()
          void useConnectionStore
            .getState()
            .forgetConnection()
            .catch(() => undefined)
            .finally(() => router.replace('/connect'))
        },
      })
      if (resumedFromBackground) {
        const activeSessionId = useSessionSelectionStore.getState().selectedSessionId
        if (
          activeSessionId !== undefined &&
          activeSessionId !== '' &&
          queryClient.getQueryData(queryKeys.sessionHistory(activeSessionId)) !== undefined
        ) {
          deltaAbort = new AbortController()
          const scope = { gatewayUrl: connection.gatewayUrl, deviceId: connection.deviceId }
          void hydrateSessionBootstrap(
            queryClient,
            new MobileApi(connection),
            scope,
            activeSessionId,
            deltaAbort.signal,
          )
        }
      }
    }
    noteAppState(AppState.currentState)
    update(false)
    const subscription = AppState.addEventListener('change', (state) => {
      const resumed = lastState !== 'active' && state === 'active'
      lastState = state
      noteAppState(state)
      update(resumed)
    })
    return () => {
      subscription.remove()
      deltaAbort?.abort()
      stop?.()
    }
  }, [connection, generation, queryClient])
  useEffect(() => {
    const cache = queryClient.getQueryCache()
    return cache.subscribe((event) => {
      if (event.type !== 'updated') return
      const key = event.query.queryKey
      if (key[0] !== 'session-list') return
      const data = event.query.state.data as SessionListPayload | undefined
      if (Array.isArray(data?.items)) noteSessionList(data.items)
    })
  }, [queryClient])
  return null
}
