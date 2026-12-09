import { format, t as message } from '@/locale'
import type { SharedEventItem } from '@/shared/dsh-presentation'
import {
  KNOWN_CONTEXT_FORMS,
  type ContentBlock,
  type EventRecord,
  type KnownContextForm,
  type NativeConversationRow,
  type NativeTurnTrigger,
  type TurnTokenUsage,
  type TurnTokenUsageRoute,
} from './session-conversation-types'

export function displayFailure(failure: unknown): { code?: string; message: string } {
  if (failure === null || typeof failure !== 'object') return { message: String(failure) }
  const record = failure as { code?: unknown; message?: unknown }
  const code = typeof record.code === 'string' ? record.code : undefined
  if (code === 'AUTH') return { code, message: '' }
  return {
    ...(code === undefined ? {} : { code }),
    message: typeof record.message === 'string' ? record.message : JSON.stringify(failure),
  }
}

export function compactSummaryText(data: EventRecord): string {
  const blocks = Array.isArray(data.summary)
    ? data.summary.filter(
        (block): block is ContentBlock => block !== null && typeof block === 'object' && !Array.isArray(block),
      )
    : []
  return blocks
    .flatMap((block) => (block.type === 'text' && typeof block.text === 'string' ? [block.text] : []))
    .join('')
}

export function summaryBlockCount(data: EventRecord): number | undefined {
  const shadowedSeqs = data.shadowedSeqs
  return Array.isArray(shadowedSeqs) ? shadowedSeqs.length : undefined
}

export function eventStepKey(data: EventRecord): string | undefined {
  const turn = numberField(data.turn)
  const step = numberField(data.step)
  return turn === undefined || step === undefined ? undefined : `${turn}:${step}`
}

export function messageBlocks(data: EventRecord): ContentBlock[] {
  const message = recordField(data.message)
  const content = message === undefined ? data.content : message.content
  return Array.isArray(content)
    ? content.filter(
        (block): block is ContentBlock => block !== null && typeof block === 'object' && !Array.isArray(block),
      )
    : []
}

/** Collect distinct non-empty string fields from an array member on a durable source. */
function collectSourceStrings(source: EventRecord | undefined, member: string, field: string): string[] {
  const list = source?.[member]
  if (!Array.isArray(list)) return []
  const seen: string[] = []
  for (const entry of list) {
    const value = stringField(recordField(entry)?.[field])
    if (value !== undefined && !seen.includes(value)) seen.push(value)
  }
  return seen
}

function contextFormOf(source: EventRecord | undefined): KnownContextForm | undefined {
  const form = stringField(source?.form)
  return form !== undefined && KNOWN_CONTEXT_FORMS.has(form) ? (form as KnownContextForm) : undefined
}

/**
 * Reads a tool-set change out of a context injection's content blocks.
 * Matches desktop `ContextInjectionRow.tsx`: applies when every content block is a tool addition or removal.
 */
function toolChangeOf(
  blocks: readonly ContentBlock[],
): Extract<NativeConversationRow, { kind: 'context' }> | undefined {
  if (blocks.length === 0 || !blocks.every((block) => block.type === 'tool-addition' || block.type === 'tool-removal'))
    return undefined
  const added = blocks.flatMap((block) => {
    const name = block.type === 'tool-addition' ? stringField(block.toolName) : undefined
    return name === undefined ? [] : [name]
  })
  const removed = blocks.flatMap((block) => {
    const name = block.type === 'tool-removal' ? stringField(block.toolName) : undefined
    return name === undefined ? [] : [name]
  })
  const single = blocks.length === 1 ? blocks[0] : undefined
  const singleName = single === undefined ? undefined : stringField(single.toolName)
  if (single !== undefined && singleName !== undefined) {
    const singleType = single.type === 'tool-addition' ? 'tool-addition' : 'tool-removal'
    return {
      kind: 'context',
      title:
        singleType === 'tool-addition'
          ? format('conversation.toolAdded', { name: singleName })
          : format('conversation.toolRemoved', { name: singleName }),
      producer: 'tools',
      toolChanges: { added, removed, single: { type: singleType, toolName: singleName } },
      text: '',
    }
  }
  const addedCount = added.length
  const removedCount = removed.length
  const summary =
    addedCount > 0 && removedCount > 0
      ? format('conversation.toolsChanged', { added: addedCount, removed: removedCount })
      : addedCount > 0
        ? format('conversation.toolsAddedCount', { count: addedCount })
        : format('conversation.toolsRemovedCount', { count: removedCount })
  const details = [
    ...(added.length > 0 ? [format('conversation.toolsAdded', { names: added.join(', ') })] : []),
    ...(removed.length > 0 ? [format('conversation.toolsRemoved', { names: removed.join(', ') })] : []),
  ].join('\n')
  return {
    kind: 'context',
    producer: 'tools',
    title: message('conversation.toolsUpdated'),
    summary,
    toolChanges: { added, removed },
    text: details,
  }
}

/**
 * Builds a context row for a logged non-user injection or developer message, mirroring
 * desktop `message.ts` and `event-projection.ts`.
 */
export function contextRowOf(
  data: EventRecord,
  sourceSeq: number | undefined,
  allowMissingSource: boolean,
): NativeConversationRow | undefined {
  const nestedMessage = recordField(data.message)
  const source = recordField(data.source) ?? recordField(nestedMessage?.source)
  const producer = stringField(source?.kind)
  if (producer === 'compact-checkpoint' || producer === 'user') return undefined
  if (!allowMissingSource && producer === undefined) return undefined
  const blocks = messageBlocks(data)
  const tools = toolChangeOf(blocks)
  if (tools !== undefined) {
    return {
      ...tools,
      ...(source === undefined ? {} : { source }),
      contentBlocks: blocks,
      ...(sourceSeq === undefined ? {} : { sourceSeq }),
    }
  }
  const text = textFromMessage(data)
  const summary = stringField(source?.summary)
  const form = contextFormOf(source)
  const hasNonTextBlock = blocks.some((block) => block.type !== 'text')
  const hasSourceBody =
    form !== undefined || (source !== undefined && Object.keys(source).some((key) => key !== 'kind'))
  if (text === undefined && summary === undefined && !hasNonTextBlock && !hasSourceBody) return undefined
  let role: 'recall' | undefined
  let producerLabel = producer ?? ''
  if (producer === 'session-reference') {
    role = 'recall'
    const labels = collectSourceStrings(source, 'references', 'label')
    if (labels.length > 0) producerLabel = labels.join(', ')
  } else if (producer === 'agent-instructions') {
    const paths = collectSourceStrings(source, 'changes', 'path')
    if (paths.length > 0) producerLabel = paths.join(', ')
  } else if (producer === 'skill-invocation') {
    producerLabel = stringField(source?.name) ?? producer
  }
  return {
    kind: 'context',
    producer: producerLabel,
    ...(role === undefined ? {} : { role }),
    ...(form === undefined ? {} : { form }),
    ...(source === undefined ? {} : { source }),
    ...(blocks.length > 0 ? { contentBlocks: blocks } : {}),
    ...(summary === undefined ? {} : { summary }),
    text: text ?? summary ?? '',
    ...(sourceSeq === undefined ? {} : { sourceSeq }),
  }
}

/** One provider/model route that contributed a billed request attempt in a Turn. */
type TurnUsageAccumulator = {
  calls: number
  inputTokens: number
  outputTokens: number
  totalTokens: number
  cacheReadTokens: number
  allCacheRead: boolean
  cacheWriteTokens: number
  allCacheWrite: boolean
  reasoningTokens: number
  allReasoning: boolean
  routes: Map<string, TurnTokenUsageRoute>
  allRoutes: boolean
}

export function turnUsageByTurn(items: readonly SharedEventItem[]): Map<number, TurnTokenUsage> {
  const accumulators = new Map<number, TurnUsageAccumulator>()
  for (const item of items) {
    if (stringField(item.event.type) !== 'assistant/message') continue
    const data = recordField(item.event.data) ?? item.event
    const turn = numberField(data.turn)
    const usage = recordField(data.usage)
    if (turn === undefined || usage === undefined) continue
    const input = numberField(usage.inputTokens) ?? 0
    const output = numberField(usage.outputTokens) ?? 0
    const cacheRead = numberField(usage.cacheReadTokens)
    const cacheWrite = numberField(usage.cacheWriteTokens)
    const reasoning = numberField(usage.reasoningTokens)
    const total = numberField(usage.totalTokens) ?? input + (cacheRead ?? 0) + (cacheWrite ?? 0) + output
    const msgSource = recordField(recordField(data.message)?.source)
    const provider = stringField(msgSource?.provider) ?? stringField(data.provider)
    const model = stringField(msgSource?.model) ?? stringField(data.model)
    const current: TurnUsageAccumulator = accumulators.get(turn) ?? {
      calls: 0,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      cacheReadTokens: 0,
      allCacheRead: true,
      cacheWriteTokens: 0,
      allCacheWrite: true,
      reasoningTokens: 0,
      allReasoning: true,
      routes: new Map<string, TurnTokenUsageRoute>(),
      allRoutes: true,
    }
    current.calls += 1
    current.inputTokens += input
    current.outputTokens += output
    current.totalTokens += total
    if (cacheRead !== undefined) current.cacheReadTokens += cacheRead
    else current.allCacheRead = false
    if (cacheWrite !== undefined) current.cacheWriteTokens += cacheWrite
    else current.allCacheWrite = false
    if (reasoning !== undefined) current.reasoningTokens += reasoning
    else current.allReasoning = false
    if (provider !== undefined && model !== undefined) {
      current.routes.set(`${provider} ${model}`, { provider, model })
    } else {
      current.allRoutes = false
    }
    accumulators.set(turn, current)
  }
  const totals = new Map<number, TurnTokenUsage>()
  for (const [turn, acc] of accumulators) {
    totals.set(turn, {
      calls: acc.calls,
      inputTokens: acc.inputTokens,
      outputTokens: acc.outputTokens,
      totalTokens: acc.totalTokens,
      ...(acc.allCacheRead ? { cacheReadTokens: acc.cacheReadTokens } : {}),
      ...(acc.allCacheWrite ? { cacheWriteTokens: acc.cacheWriteTokens } : {}),
      ...(acc.allReasoning ? { reasoningTokens: acc.reasoningTokens } : {}),
      ...(acc.allRoutes && acc.routes.size > 0 ? { routes: [...acc.routes.values()] } : {}),
    })
  }
  return totals
}

export function turnTriggerOf(data: EventRecord): NativeTurnTrigger | undefined {
  const source = recordField(data.source)
  const kind = stringField(source?.kind)
  switch (kind) {
    case 'goal':
      return 'goal'
    case 'schedule':
      return 'schedule'
    case 'subagent-settled':
      switch (stringField(source?.stopReason)) {
        case 'completed':
          return 'subagentCompleted'
        case 'aborted':
          return 'subagentAborted'
        case 'error':
          return 'subagentError'
        case 'max-tokens':
          return 'subagentMaxTokens'
        case 'refusal':
          return 'subagentRefusal'
        default:
          return 'subagentUnknown'
      }
    case 'tool-jobs':
      return 'job'
    case 'agent-message':
      return 'agent'
    case 'team-message':
      return 'team'
    case 'webhook':
      return stringField(source?.provider) === 'github' ? 'github' : 'webhook'
    case 'cordis-host-runner':
      return 'plugin'
    case 'user-approval':
      return 'approval'
    case 'retry':
      return 'continue'
    default:
      return undefined
  }
}

/** Names one waking trigger for the transcript and the exported log. */
export function triggerText(trigger: NativeTurnTrigger): string {
  switch (trigger) {
    case 'agent':
      return message('conversation.triggerAgent')
    case 'approval':
      return message('conversation.triggerApproval')
    case 'continue':
      return message('conversation.triggerContinue')
    case 'goal':
      return message('conversation.triggerGoal')
    case 'job':
      return message('conversation.triggerJob')
    case 'schedule':
      return message('conversation.triggerSchedule')
    case 'subagent':
      return message('conversation.triggerSubagent')
    case 'subagentCompleted':
      return message('conversation.triggerSubagentCompleted')
    case 'subagentAborted':
      return message('conversation.triggerSubagentAborted')
    case 'subagentError':
      return message('conversation.triggerSubagentError')
    case 'subagentMaxTokens':
      return message('conversation.triggerSubagentMaxTokens')
    case 'subagentRefusal':
      return message('conversation.triggerSubagentRefusal')
    case 'subagentUnknown':
      return message('conversation.triggerSubagentUnknown')
    case 'github':
      return message('conversation.triggerGithub')
    case 'plugin':
      return message('conversation.triggerPlugin')
    case 'team':
      return message('conversation.triggerTeam')
    case 'webhook':
      return message('conversation.triggerWebhook')
  }
}

export function humanUserText(data: EventRecord): string | undefined {
  const source = recordField(data.source)
  const kind = stringField(source?.kind)
  if (kind !== undefined && kind !== 'user') return undefined
  return textFromMessage(data)
}

export function textFromMessage(data: EventRecord): string | undefined {
  const text = messageBlocks(data)
    .flatMap((block) => (block.type === 'text' && typeof block.text === 'string' ? [block.text] : []))
    .join('')
    .trim()
  return text || undefined
}

export function presentedFiles(data: EventRecord): { path: string; description?: string }[] {
  const files = data.files
  if (!Array.isArray(files)) return []
  return files.flatMap((value) => {
    const file = recordField(value)
    const path = stringField(file?.path)
    if (path === undefined || path === '') return []
    const description = stringField(file?.description)?.trim()
    return [{ path, ...(description === undefined || description === '' ? {} : { description }) }]
  })
}

export function toolResult(data: EventRecord): { callId?: string; failed: boolean; output?: string } {
  const message = recordField(data.message)
  const source = recordField(message?.source)
  const block = Array.isArray(message?.content)
    ? message.content.find((value) => recordField(value)?.type === 'tool-result')
    : undefined
  const result = recordField(block)
  const content = Array.isArray(result?.content) ? result.content : []
  const output = content
    .flatMap((value) => {
      const row = recordField(value)
      return row?.type === 'text' && typeof row.text === 'string' ? [row.text] : []
    })
    .join('\n')
    .trim()
  return {
    ...(stringField(source?.callId) === undefined ? {} : { callId: stringField(source?.callId) }),
    failed: result?.isError === true,
    ...(output ? { output } : {}),
  }
}

export function eventTime(event: EventRecord): { time?: number } {
  const time = numberField(event.time)
  return time === undefined ? {} : { time }
}

export function recordField(value: unknown): EventRecord | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as EventRecord) : undefined
}

export function stringField(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

export function numberField(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

export function argumentDescription(value: unknown): string | undefined {
  let args: unknown = value
  if (typeof value === 'string') {
    try {
      args = JSON.parse(value) as unknown
    } catch {
      return undefined
    }
  }
  if (args === null || typeof args !== 'object' || Array.isArray(args)) return undefined
  const description = (args as Record<string, unknown>).description
  return typeof description === 'string' && description.trim() ? description.trim() : undefined
}

export function fieldText(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value.trim()
  if (value === undefined || value === null || typeof value !== 'object') return undefined
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return undefined
  }
}

const TOOL_ARGUMENT_FIELDS = [
  'command',
  'file_path',
  'path',
  'pattern',
  'query',
  'url',
  'prompt',
  'description',
] as const

export function metaOf(data: Record<string, unknown>): Record<string, unknown> | undefined {
  const meta = data.meta
  if (meta === null || typeof meta !== 'object' || Array.isArray(meta)) return undefined
  return meta as Record<string, unknown>
}

export function toolArgument(toolInput: string | undefined): string | undefined {
  if (toolInput === undefined) return undefined
  const raw = toolInput.trim()
  if (raw === '') return undefined
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return collapseLine(raw)
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return collapseLine(raw)
  const record = parsed as Record<string, unknown>
  for (const field of TOOL_ARGUMENT_FIELDS) {
    const value = record[field]
    if (typeof value === 'string' && value.trim()) return collapseLine(value)
  }
  for (const value of Object.values(record)) {
    if (typeof value === 'string' && value.trim()) return collapseLine(value)
  }
  return undefined
}

export function collapseLine(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}
