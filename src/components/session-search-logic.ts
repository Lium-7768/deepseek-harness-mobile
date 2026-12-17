import type { NativeConversationRow } from '@/components/session-conversation-logic'
import { toolFileChange } from '@/components/tool-diff-logic'
import type { NativeProcessRow, NativeRow, NativeTurnMemberRow } from '@/components/conversation-types'
import type { TranscriptListEntry } from '@/hooks/use-conversation-transcript'

export interface TranscriptOutlineItem {
  readonly entryKey: string
  readonly filePath?: string | undefined
  readonly invertedIndex: number
  readonly kind: 'user' | 'assistant' | 'file' | 'issue' | 'other'
  readonly preview: string
  readonly subtitle?: string | undefined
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
        (v): v is string => typeof v === 'string' && v.length > 0,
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
    cleanedSnippet.length > 28 ? cleanedSnippet.slice(0, 28) : '',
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

function visitConversationRows(row: NativeRow, visitor: (conv: NativeConversationRow) => void): void {
  if (row.kind === 'turn') {
    for (const member of row.rows) {
      if (member.kind === 'process') {
        for (const nested of member.rows) visitor(nested)
      } else {
        visitor(member)
      }
    }
    return
  }
  if (row.kind === 'process') {
    for (const nested of row.rows) visitor(nested)
    return
  }
  visitor(row)
}

/** Builds chronological file-change & deliverable outline items with optional direct-preview `filePath`. */
export function buildFileChangesOutline(invertedEntries: readonly TranscriptListEntry[]): TranscriptOutlineItem[] {
  const items: TranscriptOutlineItem[] = []
  for (let invIdx = invertedEntries.length - 1; invIdx >= 0; invIdx--) {
    const entry = invertedEntries[invIdx]
    if (!entry) continue
    visitConversationRows(entry.row, (conv) => {
      if (conv.kind === 'deliverables') {
        for (const f of conv.files) {
          const cleanPath = f.path.trim()
          if (!cleanPath) continue
          items.push({
            entryKey: entry.key,
            filePath: cleanPath,
            invertedIndex: invIdx,
            kind: 'file',
            preview: cleanPath,
            ...(f.description ? { subtitle: normalizeText(f.description) } : {}),
          })
        }
      } else if (conv.kind === 'tool') {
        const change = toolFileChange(conv.toolName, conv.toolInput)
        if (change !== undefined) {
          items.push({
            entryKey: entry.key,
            filePath: change.path,
            invertedIndex: invIdx,
            kind: 'file',
            preview: change.path,
            subtitle: `+${String(change.added)} / -${String(change.removed)}`,
          })
        }
      }
    })
  }
  return items
}

/** Builds chronological failure & retry outline items across tool errors, turn failures, and model retries. */
export function buildIssuesOutline(invertedEntries: readonly TranscriptListEntry[]): TranscriptOutlineItem[] {
  const items: TranscriptOutlineItem[] = []
  for (let invIdx = invertedEntries.length - 1; invIdx >= 0; invIdx--) {
    const entry = invertedEntries[invIdx]
    if (!entry) continue
    visitConversationRows(entry.row, (conv) => {
      if (conv.kind === 'turn-error') {
        const msg = normalizeText(conv.message)
        items.push({
          entryKey: entry.key,
          invertedIndex: invIdx,
          kind: 'issue',
          preview: msg.length > 140 ? `${msg.slice(0, 137)}…` : msg,
          ...(conv.code ? { subtitle: conv.code } : {}),
        })
      } else if (conv.kind === 'retry') {
        const msg = normalizeText(conv.failureMessage)
        items.push({
          entryKey: entry.key,
          invertedIndex: invIdx,
          kind: 'issue',
          preview: msg.length > 140 ? `${msg.slice(0, 137)}…` : msg,
          subtitle: `#${String(conv.retry)}/${String(conv.maxRetries)}`,
        })
      } else if (conv.kind === 'tool' && conv.state === 'failed') {
        const msg = normalizeText(conv.summary ?? conv.output ?? conv.toolName)
        items.push({
          entryKey: entry.key,
          invertedIndex: invIdx,
          kind: 'issue',
          preview: msg.length > 140 ? `${msg.slice(0, 137)}…` : msg,
          subtitle: conv.toolName,
        })
      } else if (conv.kind === 'command' && conv.state === 'error') {
        const msg = normalizeText(conv.text ?? conv.name)
        items.push({
          entryKey: entry.key,
          invertedIndex: invIdx,
          kind: 'issue',
          preview: msg.length > 140 ? `${msg.slice(0, 137)}…` : msg,
          subtitle: conv.name,
        })
      }
    })
  }
  return items
}

/** Extracts deduplicated workspace file paths touched in the session (newest first) for quick-access chips. */
export function extractTouchedSessionPaths(invertedEntries: readonly TranscriptListEntry[], limit = 10): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (let invIdx = 0; invIdx < invertedEntries.length && out.length < limit; invIdx++) {
    const entry = invertedEntries[invIdx]
    if (!entry) continue
    visitConversationRows(entry.row, (conv) => {
      if (out.length >= limit) return
      if (conv.kind === 'deliverables') {
        for (const f of conv.files) {
          const p = f.path.trim()
          if (p && !seen.has(p)) {
            seen.add(p)
            out.push(p)
          }
        }
      } else if (conv.kind === 'tool') {
        const change = toolFileChange(conv.toolName, conv.toolInput)
        if (change && !seen.has(change.path)) {
          seen.add(change.path)
          out.push(change.path)
        }
      }
    })
  }
  return out
}
