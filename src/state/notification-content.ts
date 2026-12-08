import { format, t as message } from '@/locale'

export type NoticeKind = 'ask' | 'approve' | 'done' | 'failed' | 'plan'

export interface ApprovalQuickActionMeta {
  rpcId: string
  approvalId?: string
}

export interface NoticeContent {
  threadIdentifier: string
  categoryIdentifier: string
  title: string
  subtitle: string
  body: string
  sound: string
  data: {
    sessionId: string
    kind: NoticeKind
    rpcId?: string
    approvalId?: string
  }
}

const SUBTITLE: Record<NoticeKind, () => string> = {
  ask: () => message('completion.askSubtitle'),
  approve: () => message('completion.approveSubtitle'),
  done: () => message('completion.doneSubtitle'),
  failed: () => message('completion.failedSubtitle'),
  plan: () => message('completion.planSubtitle'),
}

const SOUND: Record<NoticeKind, string> = {
  ask: 'ask.wav',
  approve: 'ask.wav',
  done: 'done.wav',
  failed: 'fail.wav',
  plan: 'plan.wav',
}

function bodyFor(kind: NoticeKind, detail: string | undefined): string {
  const text = detail?.trim()
  const hasDetail = text !== undefined && text !== ''
  switch (kind) {
    case 'ask':
      return hasDetail ? text : message('completion.askBodyFallback')
    case 'approve':
      return hasDetail ? format('completion.approveBody', { tool: text }) : message('completion.approveBodyFallback')
    case 'failed':
      return hasDetail ? text : message('completion.failedBodyFallback')
    case 'plan':
      return message('completion.planBody')
    case 'done':
      return message('completion.doneBody')
    default:
      return message('completion.doneBody')
  }
}

export function noticeContent(
  kind: NoticeKind,
  sessionId: string,
  title: string | undefined,
  detail?: string,
  approval?: ApprovalQuickActionMeta,
): NoticeContent {
  const name = title?.trim()
  const hasQuickApproval = kind === "approve" && typeof approval?.rpcId === "string" && approval.rpcId !== ""
  return {
    title: name === undefined || name === '' ? message('completion.appName') : name,
    subtitle: SUBTITLE[kind](),
    body: bodyFor(kind, detail),
    sound: SOUND[kind],
    threadIdentifier: sessionId,
    categoryIdentifier: hasQuickApproval ? 'dsh-approval' : `completion-${kind}`,
    data: {
      sessionId,
      kind,
      ...(hasQuickApproval && approval ? { rpcId: approval.rpcId } : {}),
      ...(hasQuickApproval && approval?.approvalId ? { approvalId: approval.approvalId } : {}),
    },
  }
}

export function noticeIdentifier(sessionId: string, kind: NoticeKind): string {
  return `completion:${sessionId}:${kind}`
}

export function shouldNotice({
  kind,
  focused,
  granted,
}: {
  kind: NoticeKind
  focused: boolean
  granted: boolean
}): boolean {
  if (!granted) return false
  if (!focused) return true
  return kind === 'ask' || kind === 'approve'
}

export function awaySummary(count: number): string {
  return format('completion.awaySummary', { count })
}
