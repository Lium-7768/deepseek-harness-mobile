import { wrapTextAsCodeBlock } from '@/state/quick-prompts'

const ANSI_CSI_PATTERN = /\u001B\[[0-9;?]*[ -/]*[@-~]|\u001B\][^\u0007\u001B]*(?:\u0007|\u001B\\)/g

/**
 * Strips ANSI CSI/OSC terminal escape sequences and normalizes standalone carriage-return progress rewrites.
 *
 * @param raw - Raw terminal output text.
 * @returns Clean printable terminal text.
 */
export function stripAnsiSequences(raw: string): string {
  if (raw === '') return ''
  return raw
    .replace(ANSI_CSI_PATTERN, '')
    .replace(/\r\n/g, '\n')
    .replace(/[^\n]*\r(?!\n)/g, '')
}

/**
 * Filters clean terminal log lines case-insensitively when a query is present.
 *
 * @param cleanText - ANSI-stripped terminal log.
 * @param filterQuery - Substring filter query.
 * @returns Filtered log text.
 */
export function filterJobLogText(cleanText: string, filterQuery: string): string {
  const trimmed = filterQuery.trim()
  if (trimmed === '' || cleanText === '') return cleanText
  const needle = trimmed.toLowerCase()
  return cleanText
    .split('\n')
    .filter((line) => line.toLowerCase().includes(needle))
    .join('\n')
}

/**
 * Extracts the trailing `maxLines` of a job log and wraps them in a fenced Markdown snippet with job metadata.
 *
 * @param label - Job label or identifier.
 * @param cleanText - ANSI-stripped terminal log.
 * @param maxLines - Maximum trailing lines to retain.
 * @returns Markdown snippet ready to append to the composer draft.
 */
export function formatJobLogTailCitation(label: string, cleanText: string, maxLines = 40): string {
  const trimmed = cleanText.trim()
  if (trimmed === '') return ''
  const lines = trimmed.split('\n')
  const tail = lines.slice(-Math.max(1, maxLines)).join('\n')
  const fenced = wrapTextAsCodeBlock(tail)
  const heading = label.trim() === '' ? '' : `> ${label.trim()}\n`
  return `${heading}${fenced}`
}
