import { create } from 'zustand'

const MAX_RECENT_FILES = 12

interface RecentWorkspaceFilesState {
  readonly bySession: Readonly<Record<string, readonly string[]>>
  readonly recordRecentFile: (sessionId: string, path: string) => void
}

function normalizePath(raw: string): string {
  return raw
    .trim()
    .replace(/^@/, '')
    .replace(/^\.\/+/, '')
    .replace(/:\d+(?::\d+)?$/, '')
}

/**
 * Tracks recently previewed or cited workspace file paths per session for instant quick-pick.
 */
export const useRecentWorkspaceFilesStore = create<RecentWorkspaceFilesState>((set) => ({
  bySession: {},
  recordRecentFile: (sessionId, rawPath) => {
    const cleaned = normalizePath(rawPath)
    if (sessionId.trim() === '' || cleaned === '') return
    set((state) => {
      const prev = state.bySession[sessionId] ?? []
      const next = [cleaned, ...prev.filter((item) => item !== cleaned)].slice(0, MAX_RECENT_FILES)
      return { bySession: { ...state.bySession, [sessionId]: next } }
    })
  },
}))
