import type { MobileModelProviderGroup } from '@/types/mobile'

export interface AllowedSubagentRoute {
  provider: string
  model: string
}

export function subagentRouteKey(route: AllowedSubagentRoute): string {
  return `${route.provider}\0${route.model}`
}

export function readAllowedSubagentModels(record: Record<string, unknown> | undefined): AllowedSubagentRoute[] {
  const raw = record?.allowedModels
  if (!Array.isArray(raw)) return []
  const out: AllowedSubagentRoute[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) continue
    const r = item as Record<string, unknown>
    if (typeof r.provider !== 'string' || typeof r.model !== 'string') continue
    if (!r.provider.trim() || !r.model.trim()) continue
    const route = { provider: r.provider, model: r.model }
    const k = subagentRouteKey(route)
    if (seen.has(k)) continue
    seen.add(k)
    out.push(route)
  }
  return out
}

export function toggleAllowedSubagentModel(
  current: readonly AllowedSubagentRoute[],
  target: AllowedSubagentRoute,
): AllowedSubagentRoute[] {
  const key = subagentRouteKey(target)
  const exists = current.some((r) => subagentRouteKey(r) === key)
  return exists ? current.filter((r) => subagentRouteKey(r) !== key) : [...current, target]
}

export function allCatalogSubagentRoutes(groups: readonly MobileModelProviderGroup[]): AllowedSubagentRoute[] {
  const out: AllowedSubagentRoute[] = []
  const seen = new Set<string>()
  for (const g of groups) {
    for (const m of g.models) {
      const route = { provider: g.id, model: m.id }
      const k = subagentRouteKey(route)
      if (!seen.has(k)) {
        seen.add(k)
        out.push(route)
      }
    }
  }
  return out
}
