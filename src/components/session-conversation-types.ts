// Shared types for durable desktop session -> native conversation row projection.
export interface TurnTokenUsageRoute {
  provider: string
  model: string
}

/** Token accounting for one Turn, summed the way the desktop's token meter sums attempts. */
export interface TurnTokenUsage {
  calls: number
  inputTokens: number
  outputTokens: number
  totalTokens: number
  cacheReadTokens?: number
  cacheWriteTokens?: number
  reasoningTokens?: number
  routes?: readonly TurnTokenUsageRoute[]
}

/** Producer-declared context presentation forms supported by both desktop and mobile. */
export type KnownContextForm = 'instructions' | 'catalog' | 'snapshot' | 'notice' | 'relay' | 'recall'

/** Structured tool-set changes carried by a logged context injection. */
export type ContextToolChanges = {
  readonly added: readonly string[]
  readonly removed: readonly string[]
  readonly single?: {
    readonly type: 'tool-addition' | 'tool-removal'
    readonly toolName: string
  }
}

export type NativeConversationRow =
  | {
      kind: 'user' | 'assistant'
      text: string
      rowKey?: string
      sourceSeq?: number
      time?: number
      /** Assistant only: the Turn's token accounting, when the Host reported it. */
      usage?: TurnTokenUsage
      /** The Turn this message belongs to, for the turn rail. */
      turn?: number
    }
  | {
      kind: 'reasoning'
      text: string
      /** True while streaming deltas arrive before the durable assistant message settles. */
      running?: boolean
      rowKey?: string
      sourceSeq?: number
    }
  | {
      callId?: string
      kind: 'tool'
      output?: string
      /** True while tool-call arguments are still streaming before dispatch. */
      preparing?: true
      rowKey?: string
      sourceSeq?: number
      state: 'completed' | 'failed' | 'running'
      summary?: string
      toolInput?: string
      /** The call's own metadata: a file mutation's path and diff live here. */
      toolMeta?: Readonly<Record<string, unknown>>
      toolName: string
    }
  | {
      delayMs: number
      failureMessage: string
      kind: 'retry'
      maxRetries: number
      retry: number
      rowKey?: string
      sourceSeq?: number
    }
  | {
      code?: string
      kind: 'turn-error'
      message: string
      rowKey?: string
      sourceSeq?: number
    }
  | {
      commandId?: string
      kind: 'command'
      name: string
      state: 'running' | 'success' | 'error'
      text?: string
      rowKey?: string
      sourceSeq?: number
    }
  | {
      kind: 'turn-max-tokens'
      rowKey?: string
      sourceSeq?: number
    }
  | {
      kind: 'compaction'
      shadowedItemCount?: number
      shadowedTokenCount?: number
      summary: string
      rowKey?: string
      sourceSeq?: number
    }
  | {
      /** Files this turn produced for the reader, as the Host recorded them. */
      files: readonly { path: string; description?: string }[]
      kind: 'deliverables'
      rowKey?: string
      sourceSeq?: number
    }
  | {
      /**
       * Logged context the model received: a time snapshot, the runtime context, the
       * skill catalog, project instructions, a developer message, or a cross-session recall.
       * Desktop draws these as `上下文注入 · <producer>` disclosures inside step groups.
       */
      kind: 'context'
      /** The source that produced it, e.g. `time-context` or recalled session labels. */
      producer: string
      /** Distinguishes cross-session recall and system prompts from ordinary context injections. */
      role?: 'inject' | 'recall' | 'system'
      /** Producer-declared structured presentation form; omitted renders the opaque body. */
      form?: KnownContextForm
      /** Raw durable source record for structured context-body presentation and opaque fields. */
      source?: Readonly<Record<string, unknown>>
      /** Raw durable content blocks in model order, including unknown merge-extensible blocks. */
      contentBlocks?: readonly Readonly<Record<string, unknown>>[]
      /** Structured tool-set changes when every content block is a tool addition or removal. */
      toolChanges?: ContextToolChanges
      /** A change's own heading, when the source is not a plain injection. */
      title?: string
      /** Producer-declared one-line summary, when the source carries one. */
      summary?: string
      text: string
      rowKey?: string
      sourceSeq?: number
    }
  | {
      /** What started this Turn, when it was not the reader typing. */
      kind: 'turn-trigger'
      trigger: NativeTurnTrigger
      /** The waking notification's own text, shown on demand. */
      text?: string
      /** Raw durable source record for notice-body rendering. */
      source?: Readonly<Record<string, unknown>>
      /** Raw durable content blocks in model order. */
      contentBlocks?: readonly Readonly<Record<string, unknown>>[]
      /** Recorded event timestamp for the trigger card header. */
      time?: number
      rowKey?: string
      sourceSeq?: number
    }

/** A non-human message that began a Turn. */
export type NativeTurnTrigger =
  | 'agent'
  | 'approval'
  | 'continue'
  | 'github'
  | 'goal'
  | 'job'
  | 'plugin'
  | 'schedule'
  | 'subagent'
  | 'subagentAborted'
  | 'subagentCompleted'
  | 'subagentError'
  | 'subagentMaxTokens'
  | 'subagentRefusal'
  | 'subagentUnknown'
  | 'team'
  | 'webhook'

type EventRecord = Record<string, unknown>
type ContentBlock = Record<string, unknown> & { type?: unknown; text?: unknown; toolName?: unknown }

const KNOWN_CONTEXT_FORMS: ReadonlySet<string> = new Set([
  'instructions',
  'catalog',
  'snapshot',
  'notice',
  'relay',
  'recall',
])

export type { EventRecord, ContentBlock }
export { KNOWN_CONTEXT_FORMS }
