import type { TranscriptListEntry } from '@/hooks/use-conversation-transcript'

/**
 * Extracts the latest non-empty assistant response text from a subagent transcript.
 *
 * @param entries - Ordered transcript entries.
 * @returns Trimmed Markdown text of the last assistant reply, or `undefined` when none exists.
 */
export function extractLatestSubagentAnswer(entries: readonly TranscriptListEntry[]): string | undefined {
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const row = entries[i]?.row
    if (!row) continue
    if (row.kind === 'assistant' && row.text.trim() !== '') return row.text.trim()
    if (row.kind === 'turn') {
      for (let j = row.rows.length - 1; j >= 0; j -= 1) {
        const member = row.rows[j]
        if (!member || member.kind !== 'process') continue
        for (let k = member.rows.length - 1; k >= 0; k -= 1) {
          const nested = member.rows[k]
          if (nested?.kind === 'assistant' && nested.text.trim() !== '') return nested.text.trim()
        }
      }
    }
  }
  return undefined
}
