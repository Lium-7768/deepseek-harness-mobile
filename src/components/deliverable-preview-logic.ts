/**
 * Pure search and line-jump helpers for the workspace deliverable code viewer.
 */

export type DeliverableSearchQuery =
  | { readonly kind: 'empty' }
  | { readonly kind: 'line'; readonly line: number }
  | { readonly kind: 'text'; readonly query: string }

/**
 * Parses a deliverable find input (`:128`, `#128`, or free-text search).
 *
 * @param raw - Raw user input inside the file find bar.
 * @returns Parsed line-jump or substring-search query.
 */
export function parseDeliverableSearchQuery(raw: string): DeliverableSearchQuery {
  const trimmed = raw.trim()
  if (trimmed === '') return { kind: 'empty' }
  const lineMatch = /^(?:[:#]|L)(\d+)$/i.exec(trimmed)
  if (lineMatch?.[1] !== undefined) {
    const line = Number.parseInt(lineMatch[1], 10)
    if (Number.isFinite(line) && line >= 1) return { kind: 'line', line }
  }
  return { kind: 'text', query: trimmed }
}

/**
 * Computes 1-based line numbers matching a case-insensitive substring within loaded file text.
 *
 * @param text - Loaded file text slice.
 * @param query - Raw find-bar query.
 * @param startLineOffset - 1-based line number of the first line in `text`.
 * @returns Ordered 1-based line numbers that match the query or line-jump target.
 */
export function findDeliverableMatchingLines(text: string, query: string, startLineOffset = 1): number[] {
  const parsed = parseDeliverableSearchQuery(query)
  if (parsed.kind === 'empty' || text === '') return []
  const lines = text.split('\n')
  if (parsed.kind === 'line') {
    const maxLine = startLineOffset + lines.length - 1
    return parsed.line >= startLineOffset && parsed.line <= maxLine ? [parsed.line] : []
  }
  const needle = parsed.query.toLowerCase()
  const matches: number[] = []
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    if (line !== undefined && line.toLowerCase().includes(needle)) {
      matches.push(startLineOffset + i)
    }
  }
  return matches
}
