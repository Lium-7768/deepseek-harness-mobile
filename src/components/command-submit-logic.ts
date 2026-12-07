import type { MobileApi } from '@/api/mobile-api'
import { t as message } from '@/locale'
import type { MobileCommandSubmitAttachment, MobilePromptContent } from '@/types/mobile'

/** Matches the desktop `parseCommand` leading token rule (`/^\/([a-z][a-z0-9_-]*)(?=$|[\t\n\r ])/u`). */
const SLASH_COMMAND_PATTERN = /^\/([a-z][a-z0-9_-]*)(?=$|[\t\n\r ])/u

/**
 * Extracts a leading slash command line and any accompanying image attachments from composer content.
 *
 * @param content - Prompt blocks assembled by the native composer.
 * @returns Command line and attachments when the submission starts with a valid `/command` token.
 */
export function extractLeadingSlashCommand(
  content: MobilePromptContent,
): { attachments: MobileCommandSubmitAttachment[]; line: string; name: string } | undefined {
  if (content.length === 0) return undefined
  const first = content[0]
  if (first?.type !== 'text') return undefined
  const line = first.text.trim()
  const match = SLASH_COMMAND_PATTERN.exec(line)
  if (!match) return undefined
  const attachments: MobileCommandSubmitAttachment[] = []
  for (let index = 1; index < content.length; index += 1) {
    const part = content[index]
    if (part.type !== 'image') return undefined
    attachments.push({ kind: 'image', mediaType: part.mediaType, data: part.data })
  }
  return { attachments, line, name: match[1] }
}

/**
 * Adjudicates leading `/command` input through desktop `commands/execute` before falling back to `session/prompt`.
 *
 * Desktop `session/prompt` never parses slash commands; registered commands execute on `commands/execute`,
 * whereas unregistered `/skill` invocations return `{ executed: false }` with zero side effects and continue
 * through `sendMessage`.
 *
 * @param api - Authenticated Mobile Gateway client.
 * @param sessionId - Target desktop session id.
 * @param content - Composer prompt blocks.
 * @param mode - Busy delivery mode when falling through to `sendMessage`.
 * @returns Whether a desktop command handled the submission or a prompt was queued.
 */
export async function submitSessionInput(
  api: MobileApi,
  sessionId: string,
  content: MobilePromptContent,
  mode?: 'queue' | 'steer',
): Promise<{ commandId: string; kind: 'command'; text?: string } | { kind: 'prompt' }> {
  const candidate = extractLeadingSlashCommand(content)
  if (candidate !== undefined) {
    const outcome = await api.executeCommand(sessionId, candidate.line, candidate.attachments)
    if (outcome.executed) {
      if (outcome.result.kind === 'error') {
        const detail = outcome.result.text?.trim()
        throw new Error(detail ? detail : message('conversation.sendFailedBody'))
      }
      return {
        kind: 'command',
        commandId: outcome.commandId,
        ...(outcome.result.text === undefined ? {} : { text: outcome.result.text }),
      }
    }
  }
  await api.sendMessage(sessionId, content, mode)
  return { kind: 'prompt' }
}
