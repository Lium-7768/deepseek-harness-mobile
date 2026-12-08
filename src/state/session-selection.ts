import {
  clearStoredSessionSelection,
  loadStoredSessionSelection,
  saveStoredSessionSelection,
} from '@/api/session-selection-store'
import { restorableSessionId } from '@/state/session-selection-logic'
import type { MobileConnection } from '@/types/mobile'
import { useEffect } from 'react'
import { create } from 'zustand'

export interface ActiveSubagentSelection {
  parentSessionId: string
  childSessionId: string
  mode: 'one-shot' | 'continuable'
}

export interface PendingSessionSearchTarget {
  sessionId: string
  query: string
  snippet?: string
  seq?: number
}

interface SessionSelectionState {
  selectedSessionId?: string
  activeSubagent?: ActiveSubagentSelection
  pendingSearchTarget?: PendingSessionSearchTarget
  clearSelection(): Promise<void>
  reset(): void
  restoreSelection(connection: MobileConnection, sessionIds: readonly string[]): Promise<void>
  selectSession(connection: MobileConnection, sessionId: string): Promise<void>
  selectSessionForRoute(sessionId: string): void
  setActiveSubagent(target: ActiveSubagentSelection | undefined): void
  setPendingSearchTarget(target: PendingSessionSearchTarget | undefined): void
  consumePendingSearchTarget(sessionId: string): PendingSessionSearchTarget | undefined
}

/** Keeps the active session stable across native navigation and safe application reloads. */
export const useSessionSelectionStore = create<SessionSelectionState>((set, get) => ({
  selectedSessionId: undefined,
  activeSubagent: undefined,
  pendingSearchTarget: undefined,
  async clearSelection(): Promise<void> {
    try {
      await clearStoredSessionSelection()
    } finally {
      set({ selectedSessionId: undefined, activeSubagent: undefined, pendingSearchTarget: undefined })
    }
  },
  reset(): void {
    set({ selectedSessionId: undefined, activeSubagent: undefined, pendingSearchTarget: undefined })
  },
  async restoreSelection(connection: MobileConnection, sessionIds: readonly string[]): Promise<void> {
    const stored = await loadStoredSessionSelection()
    const sessionId = restorableSessionId(stored, connection, sessionIds)
    if (sessionId === undefined && stored !== undefined) await clearStoredSessionSelection()
    set({ selectedSessionId: sessionId })
  },
  async selectSession(connection: MobileConnection, sessionId: string): Promise<void> {
    await saveStoredSessionSelection(connection, sessionId)
    set({ selectedSessionId: sessionId })
  },
  selectSessionForRoute(sessionId: string): void {
    set({ selectedSessionId: sessionId })
  },
  setActiveSubagent(target: ActiveSubagentSelection | undefined): void {
    set({ activeSubagent: target })
  },
  setPendingSearchTarget(target: PendingSessionSearchTarget | undefined): void {
    set({ pendingSearchTarget: target })
  },
  consumePendingSearchTarget(sessionId: string): PendingSessionSearchTarget | undefined {
    const current = get().pendingSearchTarget
    if (current === undefined || current.sessionId !== sessionId) return undefined
    set({ pendingSearchTarget: undefined })
    return current
  },
}))

/** Synchronizes a nested session route into the transient workspace selection state. */
export function useRouteSessionSelection(sessionId: string | undefined): void {
  const selectSessionForRoute = useSessionSelectionStore((state) => state.selectSessionForRoute)
  useEffect(() => {
    if (sessionId !== undefined && sessionId !== '') selectSessionForRoute(sessionId)
  }, [selectSessionForRoute, sessionId])
}
