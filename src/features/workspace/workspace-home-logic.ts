import type { SessionListPayload, SessionSummary } from '@/types/mobile'

export interface WorkspaceHomeOverview {
  readonly attentionSessions: readonly SessionSummary[]
  readonly recentSessions: readonly SessionSummary[]
}

/**
 * Splits non-archived sessions into high-priority attention cards (pending approvals or actively running)
 * and the top recent non-blank sessions for instant mobile resume from the Workspace home screen.
 *
 * @param payload - Session list payload from the Mobile Gateway.
 * @param recentLimit - Maximum recent resume cards to return.
 * @returns Partitioned attention and recent session summaries.
 */
export function buildWorkspaceHomeOverview(
  payload: SessionListPayload | undefined,
  recentLimit = 3,
): WorkspaceHomeOverview {
  if (!payload || payload.items.length === 0) {
    return { attentionSessions: [], recentSessions: [] }
  }
  const archived = new Set(payload.archivedSessionIds)
  const visible = payload.items.filter((item) => !archived.has(item.sessionId))
  const sorted = [...visible].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))

  const attentionSessions = sorted
    .filter((item) => (item.pendingInteractions ?? 0) > 0 || item.running === true)
    .sort((a, b) => {
      const aPending = (a.pendingInteractions ?? 0) > 0 ? 1 : 0
      const bPending = (b.pendingInteractions ?? 0) > 0 ? 1 : 0
      if (aPending !== bPending) return bPending - aPending
      return (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
    })

  const attentionIds = new Set(attentionSessions.map((item) => item.sessionId))
  const recentSessions = sorted
    .filter((item) => !attentionIds.has(item.sessionId) && item.blank !== true)
    .slice(0, Math.max(0, recentLimit))

  return { attentionSessions, recentSessions }
}
