import type { NativeConversationRow } from '@/components/session-conversation-logic'
import type { NativeProcessRow, NativeRow, NativeTurnMemberRow } from '@/components/conversation-types'
import type { TranscriptListEntry } from '@/hooks/use-conversation-transcript'

export interface TranscriptOutlineItem {
  readonly entryKey: string
  readonly invertedIndex: number
  readonly kind: 'user' | 'assistant' | 'other'
  readonly preview: string
  readonly time?: number
}

function normalizeText(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim()
}

function collectConversationTexts(row: NativeConversationRow): string[] {
  switch (row.kind) {
    case 'user':
    case 'assistant':
    case 'reasoning':
    case 'context':
      return row.text ? [row.text] : []
    case 'command':
    case 'turn-trigger':
      return row.text ? [row.text] : []
    case 'compaction':
      return row.summary ? [row.summary] : []
    case 'retry':
      return row.failureMessage ? [row.failureMessage] : []
    case 'turn-error':
      return row.message ? [row.message] : []
    case 'turn-max-tokens':
      return []
    case 'tool':
      return [row.summary, row.toolName, row.toolInput, row.output].filter(
        (v): v is string => typeof v === "string" && v.length > 0,
      )
    case 'deliverables':
      return row.files.flatMap((f) => (f.description ? [f.path, f.description] : [f.path]))
    default:
      return []
  }
}

function collectProcessTexts(row: NativeProcessRow): string[] {
  return [row.title, ...row.rows.flatMap(collectConversationTexts)]
}

function collectTurnMemberTexts(row: NativeTurnMemberRow): string[] {
  return row.kind === 'process' ? collectProcessTexts(row) : collectConversationTexts(row)
}

export function collectRowSearchTexts(row: NativeRow): string[] {
  if (row.kind === 'turn') return [row.title, ...row.rows.flatMap(collectTurnMemberTexts)]
  if (row.kind === 'process') return collectProcessTexts(row)
  return collectConversationTexts(row)
}

/** Builds chronological user-prompt outline items with their corresponding inverted FlatList index. */
export function buildPromptOutline(invertedEntries: readonly TranscriptListEntry[]): TranscriptOutlineItem[] {
  const items: TranscriptOutlineItem[] = []
  for (let invIdx = invertedEntries.length - 1; invIdx >= 0; invIdx--) {
    const entry = invertedEntries[invIdx]
    if (!entry) continue
    const { row } = entry
    if (row.kind === 'user' || row.kind === 'turn-trigger') {
      const preview = normalizeText(row.text ?? '')
      if (!preview) continue
      items.push({
        entryKey: entry.key,
        invertedIndex: invIdx,
        kind: 'user',
        preview: preview.length > 140 ? `${preview.slice(0, 137)}…` : preview,
        ...(row.time !== undefined ? { time: row.time } : {}),
      })
    }
  }
  return items
}

/** Searches loaded transcript entries for a query string and returns hits with snippets and inverted indices. */
export function searchTranscriptEntries(
  invertedEntries: readonly TranscriptListEntry[],
  query: string,
): TranscriptOutlineItem[] {
  const q = normalizeText(query).toLowerCase()
  if (!q) return []
  const matches: TranscriptOutlineItem[] = []
  for (let invIdx = invertedEntries.length - 1; invIdx >= 0; invIdx--) {
    const entry = invertedEntries[invIdx]
    if (!entry) continue
    const texts = collectRowSearchTexts(entry.row)
    for (const raw of texts) {
      const normalized = normalizeText(raw)
      const hitPos = normalized.toLowerCase().indexOf(q)
      if (hitPos < 0) continue
      const start = Math.max(0, hitPos - 36)
      const end = Math.min(normalized.length, hitPos + q.length + 72)
      const snippet = `${start > 0 ? '…' : ''}${normalized.slice(start, end)}${end < normalized.length ? '…' : ''}`
      matches.push({
        entryKey: entry.key,
        invertedIndex: invIdx,
        kind: entry.row.kind === 'user' ? 'user' : entry.row.kind === 'assistant' ? 'assistant' : 'other',
        preview: snippet,
        ...('time' in entry.row && typeof entry.row.time === 'number' ? { time: entry.row.time } : {}),
      })
      break
    }
  }
  return matches
}

/** Finds the best matching entry in invertedEntries for a drawer content-search hit (snippet + query). */
export function findMatchingTranscriptEntry(
  invertedEntries: readonly TranscriptListEntry[],
  query: string,
  snippet?: string,
): { entryKey: string; invertedIndex: number } | undefined {
  const cleanedSnippet = snippet ? normalizeText(snippet.replace(/^[…\.]{1,3}|[…\.]{1,3}$/g, '')).toLowerCase() : ''
  const snippetProbes = [
    cleanedSnippet,
    cleanedSnippet.length > 28 ? cleanedSnippet.slice(0, 28) : "",
    normalizeText(query).toLowerCase(),
  ].filter((p) => p.length > 0)

  for (const probe of snippetProbes) {
    for (let invIdx = 0; invIdx < invertedEntries.length; invIdx++) {
      const entry = invertedEntries[invIdx]
      if (!entry) continue
      const texts = collectRowSearchTexts(entry.row)
      if (texts.some((t) => normalizeText(t).toLowerCase().includes(probe))) {
        return { entryKey: entry.key, invertedIndex: invIdx }
      }
    }
  }
  return undefined
}
