import { stripAnsiSequences } from '@/components/job-output-logic'
import { wrapTextAsCodeBlock } from '@/state/quick-prompts'

/**
 * Formats a failed tool invocation (command/title, exit code, and trailing output) as a Markdown draft citation.
 *
 * @param params - Tool summary/title, optional exit label, and raw output text.
 * @returns Markdown snippet ready to append to the composer draft.
 */
export function formatToolFailureCitation(params: {
  readonly exitLabel?: string | undefined
  readonly output: string
  readonly title: string
  readonly maxLines?: number | undefined
}): string {
  const clean = stripAnsiSequences(params.output).trim()
  const maxLines = Math.max(1, params.maxLines ?? 35)
  const tail = clean === '' ? '' : clean.split('\n').slice(-maxLines).join('\n')
  const headerParts = [params.title.trim(), params.exitLabel?.trim()].filter((p): p is string =>
    Boolean(p && p.length > 0),
  )
  const header = headerParts.length > 0 ? `> ${headerParts.join(' · ')}` : ''
  const fenced = tail === '' ? '' : wrapTextAsCodeBlock(tail)
  return [header, fenced].filter((s) => s.length > 0).join('\n')
}

/**
 * Formats a turn-level execution failure (`turn-error`) as a blockquote draft citation.
 *
 * @param messageText - Turn error message.
 * @param code - Optional error code.
 * @returns Markdown blockquote ready to append to the composer draft.
 */
export function formatTurnFailureCitation(messageText: string, code?: string): string {
  const trimmed = messageText.trim()
  if (trimmed === '' && !code) return ''
  const prefix = code && code.trim() !== '' ? `[${code.trim()}] ` : ''
  return `${prefix}${trimmed}`
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n')
}
