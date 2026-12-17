/**
 * Hands a session log to the platform share sheet or clipboard as formatted Markdown.
 *
 * The log is read from the Gateway (which owns durable history), rendered by the
 * pure renderer in `session-log.ts`, and either copied directly or written to the
 * cache directory and offered to the device share sheet.
 */
import { type MobileApi } from '@/api/mobile-api'
import { projectNativeConversationRows } from '@/components/session-conversation-logic'
import { t } from '@/locale'
import type { SharedEventItem } from '@/shared/dsh-presentation'
import { File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import { collectSessionHistory } from './session-history'
import { renderSessionLog, sessionLogFileName } from './session-log'

/** What the share attempt did, so the caller can raise the right alert. */
export type SessionLogShareOutcome = 'empty' | 'shared' | 'unsupported'

/** What the clipboard export attempt did. */
export type SessionLogCopyOutcome = 'copied' | 'empty'

/**
 * Builds the rendered Markdown transcript for one session, or `undefined` when empty.
 *
 * @param client - Gateway client for the paired device.
 * @param session - Session identity and title.
 * @param now - Clock reading for the export stamp.
 * @returns Formatted Markdown string, or `undefined` when no visible rows exist.
 */
export async function buildSessionLogMarkdown(
  client: MobileApi,
  session: { sessionId: string; title: string },
  now: Date = new Date(),
): Promise<string | undefined> {
  const history = await collectSessionHistory((beforeSeq) =>
    client.sessionHistory(session.sessionId, beforeSeq === undefined ? {} : { beforeSeq }),
  )
  const rows = projectNativeConversationRows(history.items as SharedEventItem[])
  if (rows.length === 0) return undefined
  return renderSessionLog(rows, {
    exportedAt: exportStamp(now),
    sessionId: session.sessionId,
    title: session.title,
    truncated: history.truncated,
  })
}

/**
 * Copies one session transcript as formatted Markdown to the system clipboard.
 *
 * @param client - Gateway client for the paired device.
 * @param session - Session to copy; the title becomes the document heading.
 * @param now - Clock reading for the export stamp.
 * @returns Whether the transcript reached the clipboard or held nothing.
 */
export async function copySessionLogMarkdown(
  client: MobileApi,
  session: { sessionId: string; title: string },
  now: Date = new Date(),
): Promise<SessionLogCopyOutcome> {
  const markdown = await buildSessionLogMarkdown(client, session, now)
  if (markdown === undefined) return 'empty'
  const clip = await import('expo-clipboard')
  await clip.setStringAsync(markdown)
  return 'copied'
}

/**
 * Export one session log through the share sheet.
 *
 * @param client - Gateway client for the paired device.
 * @param session - Session to export; the title becomes the document heading.
 * @param now - Clock reading for the export stamp.
 * @returns Whether the sheet opened, the session held nothing, or the device cannot share.
 */
export async function shareSessionLog(
  client: MobileApi,
  session: { sessionId: string; title: string },
  now: Date = new Date(),
): Promise<SessionLogShareOutcome> {
  if (!(await Sharing.isAvailableAsync())) return 'unsupported'
  const markdown = await buildSessionLogMarkdown(client, session, now)
  if (markdown === undefined) return 'empty'
  const file = new File(Paths.cache, sessionLogFileName(session.sessionId))
  file.create({ overwrite: true })
  file.write(markdown)
  try {
    await Sharing.shareAsync(file.uri, { dialogTitle: t('log.dialogTitle'), mimeType: 'text/markdown' })
  } finally {
    try {
      if (file.exists) file.delete()
    } catch {
      // Ignore temporary share cache cleanup errors.
    }
  }
  return 'shared'
}

function exportStamp(now: Date): string {
  return now.toLocaleString('zh-CN', {
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
    minute: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}
