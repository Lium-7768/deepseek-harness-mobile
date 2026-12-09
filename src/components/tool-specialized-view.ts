import type { ToolRowView } from '@/components/tool-row-view'

export interface WebSearchSourceItem {
  title: string
  url: string
  domain: string
}

/** Extracts actionable workspace file path from file-oriented ToolRowViews (`read`, `mutation`, `office`, `image`). */
export function actionableToolFilePath(view: ToolRowView): string | undefined {
  if (view.kind === 'read' || view.kind === 'mutation' || view.kind === 'office' || view.kind === 'image') {
    const trimmed = view.path.trim()
    return trimmed !== '' ? trimmed : undefined
  }
  return undefined
}

/** Extracts deduplicated HTTP(S) result sources from `web_search` / `web_fetch` output text (Markdown links, JSON fields, or raw URLs). */
export function extractWebSearchSources(body: string | undefined, primaryUrl?: string): WebSearchSourceItem[] {
  const out: WebSearchSourceItem[] = []
  const seen = new Set<string>()
  const add = (rawUrl: string, rawTitle?: string) => {
    const cleaned = rawUrl.trim().replace(/[),.;\]]+$/, '')
    if (!/^https?:\/\//i.test(cleaned)) return
    if (seen.has(cleaned)) return
    try {
      const parsed = new URL(cleaned)
      seen.add(cleaned)
      const domain = parsed.hostname.replace(/^www\./i, '')
      const title =
        rawTitle && rawTitle.trim() !== '' ? rawTitle.trim() : domain + (parsed.pathname !== '/' ? parsed.pathname : '')
      out.push({ title, url: cleaned, domain })
    } catch {
      // Ignore malformed URL.
    }
  }
  if (primaryUrl) add(primaryUrl)
  if (!body) return out

  // 1. Markdown links: [title](https://...)
  for (const m of body.matchAll(/\[([^\]\n]{1,160})\]\((https?:\/\/[^)\s]+)\)/g)) {
    if (m[2]) add(m[2], m[1])
  }
  // 2. JSON-like `"title": "...", "url": "https://..."` pairs
  for (const m of body.matchAll(/"title"\s*:\s*"([^"\n]{1,160})"[^}]{0,240}?"url"\s*:\s*"(https?:\/\/[^"\s]+)"/g)) {
    if (m[2]) add(m[2], m[1])
  }
  // 3. Bare URLs fallback
  for (const m of body.matchAll(/https?:\/\/[^\s"'<>\]]+/g)) {
    if (m[0]) add(m[0])
    if (out.length >= 12) break
  }
  return out.slice(0, 12)
}
