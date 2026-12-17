import type { MobileModelProviderGroup } from '@/types/mobile'
import { catalogModelLabel } from '@/components/session-selection-logic'
import { create } from 'zustand'

const MAX_RECENT_MODELS = 6

export interface RecentModelRoute {
  readonly provider: string
  readonly model: string
}

export interface ResolvedRecentModel {
  readonly choice: RecentModelRoute
  readonly key: string
  readonly label: string
  readonly providerName: string
}

interface RecentModelsState {
  readonly recent: readonly RecentModelRoute[]
  readonly clearRecentModels: () => void
  readonly recordRecentModel: (choice: RecentModelRoute) => void
}

/**
 * Tracks recently selected model routes so users can bounce between favorite models in one tap.
 */
export const useRecentModelsStore = create<RecentModelsState>((set) => ({
  recent: [],
  clearRecentModels: () => set({ recent: [] }),
  recordRecentModel: (choice) => {
    const provider = choice.provider.trim()
    const model = choice.model.trim()
    if (provider === '' || model === '') return
    set((state) => {
      const filtered = state.recent.filter((item) => !(item.provider === provider && item.model === model))
      return { recent: [{ provider, model }, ...filtered].slice(0, MAX_RECENT_MODELS) }
    })
  },
}))

/**
 * Resolves stored recent model routes against the live provider catalog, omitting unavailable
 * routes and the already-active selection.
 *
 * @param groups - Available provider groups in the current catalog.
 * @param recent - Stored recent model routes, newest first.
 * @param activeSelection - Currently active route to exclude from quick-switch chips.
 * @returns Resolved recent model chips ready to render.
 */
export function resolveRecentModels(
  groups: readonly MobileModelProviderGroup[],
  recent: readonly RecentModelRoute[],
  activeSelection?: RecentModelRoute,
): ResolvedRecentModel[] {
  const resolved: ResolvedRecentModel[] = []
  for (const route of recent) {
    if (
      activeSelection !== undefined &&
      activeSelection.provider === route.provider &&
      activeSelection.model === route.model
    ) {
      continue
    }
    const group = groups.find((candidate) => candidate.id === route.provider)
    if (!group) continue
    const model = group.models.find((candidate) => candidate.id === route.model)
    if (!model) continue
    const choice = { provider: group.id, model: model.id }
    resolved.push({
      choice,
      key: `recent:${group.id}:${model.id}`,
      label: catalogModelLabel(groups as MobileModelProviderGroup[], choice),
      providerName: group.name,
    })
  }
  return resolved
}
