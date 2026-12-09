import { t as message } from '@/locale'
import type { SharedEventItem } from '@/shared/dsh-presentation'
import {
  argumentDescription,
  compactSummaryText,
  contextRowOf,
  displayFailure,
  eventStepKey,
  eventTime,
  fieldText,
  humanUserText,
  messageBlocks,
  metaOf,
  numberField,
  presentedFiles,
  recordField,
  stringField,
  summaryBlockCount,
  textFromMessage,
  toolArgument,
  toolResult,
  triggerText,
  turnTriggerOf,
  turnUsageByTurn,
} from './session-conversation-helpers'
import type {
  ContextToolChanges,
  KnownContextForm,
  NativeConversationRow,
  NativeTurnTrigger,
  TurnTokenUsage,
  TurnTokenUsageRoute,
} from './session-conversation-types'

export {
  toolArgument,
  triggerText,
  type ContextToolChanges,
  type KnownContextForm,
  type NativeConversationRow,
  type NativeTurnTrigger,
  type TurnTokenUsage,
  type TurnTokenUsageRoute,
}

/**
 * Projects desktop durable session events into ordered native conversation rows.
 *
 * The projection deliberately preserves the same durable distinctions the desktop
 * conversation uses: assistant prose and reasoning are separate, a tool call is
 * updated by its correlated result, developer/context injections retain their
 * structured form and source metadata, and model retries remain expandable rows.
 *
 * @param items - Gateway history and SSE events ordered by durable sequence.
 * @returns Native rows derived only from desktop session events.
 */
function isSortedBySeq(items: readonly SharedEventItem[]): boolean {
  for (let i = 1; i < items.length; i += 1) {
    if ((items[i - 1]?.seq ?? 0) > (items[i]?.seq ?? 0)) return false
  }
  return true
}

export function projectNativeConversationRows(items: readonly SharedEventItem[]): NativeConversationRow[] {
  const orderedItems = isSortedBySeq(items)
    ? items
    : [...items].sort((left, right) => (left.seq ?? 0) - (right.seq ?? 0))
  const turnUsage = turnUsageByTurn(orderedItems)
  const rows: NativeConversationRow[] = []
  const removedIndices = new Set<number>()
  const toolRowByCallId = new Map<string, number>()
  const runningToolIndicesByTurn = new Map<number, number[]>()
  const recordTurnTool = (turn: number | undefined, rowIndex: number): void => {
    if (turn === undefined) return
    const list = runningToolIndicesByTurn.get(turn)
    if (list === undefined) runningToolIndicesByTurn.set(turn, [rowIndex])
    else list.push(rowIndex)
  }
  const commandRowByCommandId = new Map<string, number>()
  const streamingRowByBlock = new Map<string, number>()
  const streamingRowsByStepKind = new Map<string, number[]>()
  const streamingReasoningIndicesByTurn = new Map<number, number[]>()
  const streamingReasoningByStep = new Map<string, Array<{ blockIndex: number; rowIndex: number }>>()
  const settleStepReasoning = (stepKey: string | undefined, keepBlockIndex?: number): void => {
    if (stepKey === undefined) return
    const entries = streamingReasoningByStep.get(stepKey)
    if (entries === undefined) return
    const remaining: Array<{ blockIndex: number; rowIndex: number }> = []
    for (const entry of entries) {
      if (keepBlockIndex !== undefined && entry.blockIndex === keepBlockIndex) {
        remaining.push(entry)
        continue
      }
      const existing = rows[entry.rowIndex]
      if (existing?.kind === 'reasoning' && existing.running === true) {
        const { running: _running, ...settledReasoning } = existing
        rows[entry.rowIndex] = settledReasoning
      }
    }
    if (remaining.length === 0) streamingReasoningByStep.delete(stepKey)
    else streamingReasoningByStep.set(stepKey, remaining)
  }
  // The first row each step streamed for a kind, so its settled message replaces that row
  // in place instead of appending a second copy at the end of the Turn.
  const settledRowByStep = new Map<string, number>()
  // Consecutive retries of one step fold into a single row, matching desktop `retry.ts`.
  const retryRowByStep = new Map<string, number>()
  let sawSystemPrompt = false
  for (const item of orderedItems) {
    const event = item.event
    const type = stringField(event.type)
    const data = recordField(event.data) ?? event
    const sourceSeq = item.seq
    if (type === 'system/message') {
      const text = textFromMessage(data)
      if (text !== undefined) {
        rows.push({
          kind: 'context',
          producer: 'system-prompt',
          role: 'system',
          title: message(sawSystemPrompt ? 'conversation.systemPromptUpdate' : 'conversation.systemPrompt'),
          text,
          ...(sourceSeq === undefined ? {} : { sourceSeq }),
        })
        sawSystemPrompt = true
      }
      continue
    }
    if (type === 'developer/message') {
      const nested = recordField(data.message) ?? data
      const context = contextRowOf(nested, sourceSeq, true)
      if (context !== undefined) rows.push(context)
      continue
    }
    if (type === 'assistant/chunk') {
      const stepKey = eventStepKey(data)
      const turn = numberField(data.turn)
      const chunk = recordField(data.chunk)
      const chunkType = stringField(chunk?.type)
      const index = numberField(chunk?.index)
      const text = typeof chunk?.text === 'string' && chunk.text.length > 0 ? chunk.text : undefined
      if (stepKey !== undefined && index !== undefined && chunkType !== 'reasoning-delta') {
        settleStepReasoning(stepKey)
      }
      if (chunkType === 'tool-call-delta') {
        settleStepReasoning(stepKey)
        const callId = stringField(chunk?.id)
        const delta = typeof chunk?.argumentsDelta === 'string' ? chunk.argumentsDelta : ''
        if (callId !== undefined) {
          const existingIndex = toolRowByCallId.get(callId)
          if (existingIndex !== undefined) {
            const existing = rows[existingIndex]
            if (existing?.kind === 'tool' && existing.preparing === true) {
              const nextInput = `${existing.toolInput ?? ''}` + delta
              rows[existingIndex] = { ...existing, ...(nextInput === '' ? {} : { toolInput: nextInput }) }
            }
          } else {
            const toolName = stringField(chunk?.name)
            if (toolName !== undefined) {
              rows.push({
                kind: 'tool',
                callId,
                preparing: true,
                state: 'running',
                toolName,
                ...(delta === '' ? {} : { toolInput: delta }),
                ...(sourceSeq === undefined ? {} : { sourceSeq }),
              })
              toolRowByCallId.set(callId, rows.length - 1)
              recordTurnTool(turn, rows.length - 1)
            }
          }
        }
        continue
      }
      if (chunkType === 'block-end') {
        const block = recordField(chunk?.block)
        if (stringField(block?.type) === 'tool-call') {
          const callId = stringField(block?.id)
          const existingIndex = callId === undefined ? undefined : toolRowByCallId.get(callId)
          if (existingIndex !== undefined) {
            const existing = rows[existingIndex]
            if (existing?.kind === 'tool' && existing.preparing === true) {
              const nextName = stringField(block?.name) ?? existing.toolName
              const nextArgs = fieldText(block?.arguments) ?? existing.toolInput
              rows[existingIndex] = {
                ...existing,
                toolName: nextName,
                ...(nextArgs === undefined ? {} : { toolInput: nextArgs }),
              }
            }
          }
        }
        continue
      }
      if (
        stepKey !== undefined &&
        index !== undefined &&
        text !== undefined &&
        (chunkType === 'reasoning-delta' || chunkType === 'text-delta')
      ) {
        const kind = chunkType === 'reasoning-delta' ? 'reasoning' : 'assistant'
        if (kind === 'reasoning') settleStepReasoning(stepKey, index)
        const blockKey = `${stepKey}:${kind}:${index}`
        const rowIndex = streamingRowByBlock.get(blockKey)
        if (rowIndex !== undefined) {
          const existing = rows[rowIndex]
          if (existing?.kind === kind) {
            rows[rowIndex] = { ...existing, text: `${existing.text}${text}` }
            continue
          }
        }
        const settledKey = `${stepKey}:${kind}`
        const rowKey = !settledRowByStep.has(settledKey) ? `step:${settledKey}` : `stream:${blockKey}`
        if (kind === 'reasoning') {
          rows.push({
            kind,
            rowKey,
            running: true,
            text,
            ...(sourceSeq === undefined ? {} : { sourceSeq }),
          })
          const stepList = streamingReasoningByStep.get(stepKey)
          if (stepList === undefined)
            streamingReasoningByStep.set(stepKey, [{ blockIndex: index, rowIndex: rows.length - 1 }])
          else stepList.push({ blockIndex: index, rowIndex: rows.length - 1 })
          if (turn !== undefined) {
            const list = streamingReasoningIndicesByTurn.get(turn)
            if (list === undefined) streamingReasoningIndicesByTurn.set(turn, [rows.length - 1])
            else list.push(rows.length - 1)
          }
        } else {
          rows.push({ kind, rowKey, text, ...(sourceSeq === undefined ? {} : { sourceSeq }) })
        }
        streamingRowByBlock.set(blockKey, rows.length - 1)
        const stepKindList = streamingRowsByStepKind.get(settledKey)
        if (stepKindList === undefined) streamingRowsByStepKind.set(settledKey, [rows.length - 1])
        else stepKindList.push(rows.length - 1)
        if (!settledRowByStep.has(settledKey)) settledRowByStep.set(settledKey, rows.length - 1)
      }
      continue
    }
    if (type === 'user/message') {
      const trigger = turnTriggerOf(data)
      if (trigger !== undefined) {
        const text = textFromMessage(data)
        const source = recordField(data.source)
        const blocks = messageBlocks(data)
        rows.push({
          kind: 'turn-trigger',
          trigger,
          ...(text === undefined ? {} : { text }),
          ...(source === undefined ? {} : { source }),
          ...(blocks.length > 0 ? { contentBlocks: blocks } : {}),
          ...eventTime(event),
          ...(sourceSeq === undefined ? {} : { sourceSeq }),
        })
        continue
      }
      const context = contextRowOf(data, sourceSeq, false)
      if (context !== undefined) {
        rows.push(context)
        continue
      }
      const text = humanUserText(data)
      if (text)
        rows.push({
          kind: 'user',
          text,
          ...(numberField(data.turn) === undefined ? {} : { turn: numberField(data.turn) as number }),
          ...(sourceSeq === undefined ? {} : { sourceSeq }),
          ...eventTime(event),
        })
      continue
    }
    if (type === 'assistant/message') {
      const stepKey = eventStepKey(data)
      settleStepReasoning(stepKey)
      const settled = {
        reasoning: messageBlocks(data)
          .flatMap((block) => (block.type === 'reasoning' && typeof block.text === 'string' ? [block.text.trim()] : []))
          .filter((text) => text !== '')
          .join('\n\n'),
        text: messageBlocks(data)
          .flatMap((block) => (block.type === 'text' && typeof block.text === 'string' ? [block.text] : []))
          .join('')
          .trim(),
      }
      const turn = numberField(data.turn)
      const usage = turn === undefined ? undefined : turnUsage.get(turn)
      for (const kind of ['reasoning', 'assistant'] as const) {
        const text = kind === 'reasoning' ? settled.reasoning : settled.text
        if (text === '') continue
        const slot = stepKey === undefined ? undefined : settledRowByStep.get(`${stepKey}:${kind}`)
        const extra =
          kind === 'assistant'
            ? {
                ...(turn === undefined ? {} : { turn }),
                ...(usage === undefined ? {} : { usage }),
                ...eventTime(event),
              }
            : {}
        const stepRowKey = stepKey === undefined ? undefined : `step:${stepKey}:${kind}`
        if (slot !== undefined) {
          const stableKey = rows[slot]?.rowKey ?? stepRowKey
          rows[slot] = {
            kind,
            ...(stableKey === undefined ? {} : { rowKey: stableKey }),
            text,
            ...(sourceSeq === undefined ? {} : { sourceSeq }),
            ...extra,
          } as NativeConversationRow
          // Remove any secondary streamed blocks of the same step & kind so the settled message never duplicates them.
          const streamed = stepKey === undefined ? undefined : streamingRowsByStepKind.get(`${stepKey}:${kind}`)
          if (streamed !== undefined) {
            for (const rowIndex of streamed) {
              if (rowIndex !== slot) removedIndices.add(rowIndex)
            }
          }
          continue
        }
        rows.push({
          kind,
          ...(stepRowKey === undefined ? {} : { rowKey: stepRowKey }),
          text,
          ...(sourceSeq === undefined ? {} : { sourceSeq }),
          ...extra,
        } as NativeConversationRow)
        if (stepKey !== undefined) settledRowByStep.set(`${stepKey}:${kind}`, rows.length - 1)
      }
      continue
    }
    if (type === 'tool/call') {
      settleStepReasoning(eventStepKey(data))
      const callId = stringField(data.callId)
      const toolName = stringField(data.name) ?? message('session.toolCall')
      const summary = fieldText(data.description) ?? argumentDescription(data.arguments)
      const row: NativeConversationRow = {
        kind: 'tool',
        state: 'running',
        toolName,
        ...(callId === undefined ? {} : { callId }),
        ...(fieldText(data.arguments) === undefined ? {} : { toolInput: fieldText(data.arguments) }),
        ...(metaOf(data) === undefined ? {} : { toolMeta: metaOf(data) }),
        ...(summary === undefined ? {} : { summary }),
        ...(sourceSeq === undefined ? {} : { sourceSeq }),
      }
      const preparingIndex = callId === undefined ? undefined : toolRowByCallId.get(callId)
      if (preparingIndex !== undefined && rows[preparingIndex]?.kind === 'tool') {
        const previous = rows[preparingIndex]
        rows[preparingIndex] = {
          ...row,
          ...(previous.rowKey === undefined ? {} : { rowKey: previous.rowKey }),
          ...(previous.sourceSeq === undefined ? {} : { sourceSeq: previous.sourceSeq }),
        }
        continue
      }
      rows.push(row)
      if (callId !== undefined) toolRowByCallId.set(callId, rows.length - 1)
      recordTurnTool(numberField(data.turn), rows.length - 1)
      continue
    }
    if (type === 'tool/result') {
      const result = toolResult(data)
      if (result.callId !== undefined) {
        const rowIndex = toolRowByCallId.get(result.callId)
        if (rowIndex !== undefined) {
          const existing = rows[rowIndex]
          if (existing?.kind === 'tool') {
            const resultMeta = metaOf(data)
            rows[rowIndex] = {
              ...existing,
              state: result.failed ? 'failed' : 'completed',
              ...(result.output === undefined ? {} : { output: result.output }),
              ...(resultMeta === undefined ? {} : { toolMeta: resultMeta }),
            }
            continue
          }
        }
      }
      rows.push({
        kind: 'tool',
        state: result.failed ? 'failed' : 'completed',
        toolName: message('session.toolResult'),
        ...(result.output === undefined ? {} : { output: result.output }),
        ...(metaOf(data) === undefined ? {} : { toolMeta: metaOf(data) }),
        ...(sourceSeq === undefined ? {} : { sourceSeq }),
      })
      continue
    }
    if (type === 'llm/retry') {
      const failure = recordField(data.failure)
      const retry = numberField(data.retry) ?? 1
      const stepKey = eventStepKey(data)
      const nextRow: NativeConversationRow = {
        delayMs: numberField(data.delayMs) ?? 0,
        failureMessage: stringField(failure?.message) ?? message('session.modelRequestFailed'),
        kind: 'retry',
        maxRetries: numberField(data.maxRetries) ?? retry,
        retry,
        ...(sourceSeq === undefined ? {} : { sourceSeq }),
      }
      const existingIndex =
        stepKey !== undefined
          ? retryRowByStep.get(stepKey)
          : rows.length > 0 && rows[rows.length - 1]?.kind === 'retry'
            ? rows.length - 1
            : undefined
      if (existingIndex !== undefined) {
        const existing = rows[existingIndex]
        if (existing?.kind === 'retry') {
          rows[existingIndex] = {
            ...nextRow,
            ...(existing.rowKey === undefined ? {} : { rowKey: existing.rowKey }),
            ...(existing.sourceSeq === undefined ? {} : { sourceSeq: existing.sourceSeq }),
          }
          continue
        }
      }
      rows.push(nextRow)
      if (stepKey !== undefined) retryRowByStep.set(stepKey, rows.length - 1)
      continue
    }
    if (type === 'command/run') {
      const commandId = stringField(data.commandId)
      rows.push({
        ...(commandId === undefined ? {} : { commandId }),
        kind: 'command',
        name: stringField(data.name) ?? message('session.command'),
        state: 'running',
        ...(stringField(data.source) === undefined ? {} : { text: stringField(data.source) }),
        ...(sourceSeq === undefined ? {} : { sourceSeq }),
      })
      if (commandId !== undefined) commandRowByCommandId.set(commandId, rows.length - 1)
      continue
    }
    if (type === 'command/done') {
      const commandId = stringField(data.commandId)
      if (commandId !== undefined) {
        const rowIndex = commandRowByCommandId.get(commandId)
        if (rowIndex !== undefined) {
          const existing = rows[rowIndex]
          if (existing?.kind === 'command') {
            rows[rowIndex] = {
              ...existing,
              state: stringField(data.kind) === 'error' ? 'error' : 'success',
              ...(stringField(data.text) === undefined ? {} : { text: stringField(data.text) }),
            }
            continue
          }
        }
      }
      rows.push({
        ...(commandId === undefined ? {} : { commandId }),
        kind: 'command',
        name: message('session.commandResult'),
        state: stringField(data.kind) === 'error' ? 'error' : 'success',
        ...(stringField(data.text) === undefined ? {} : { text: stringField(data.text) }),
        ...(sourceSeq === undefined ? {} : { sourceSeq }),
      })
      continue
    }
    if (type === 'deliverables/presented') {
      const files = presentedFiles(data)
      if (files.length > 0)
        rows.push({ files, kind: 'deliverables', ...(sourceSeq === undefined ? {} : { sourceSeq }) })
      continue
    }
    if (type === 'compaction/summary') {
      rows.push({
        kind: 'compaction',
        summary: compactSummaryText(data),
        ...(summaryBlockCount(data) === undefined ? {} : { shadowedItemCount: summaryBlockCount(data) }),
        ...(numberField(data.shadowedTokenCount) === undefined
          ? {}
          : { shadowedTokenCount: numberField(data.shadowedTokenCount) }),
        ...(sourceSeq === undefined ? {} : { sourceSeq }),
      })
      continue
    }
    if (type === 'turn/end') {
      const turn = numberField(data.turn)
      const reason = recordField(data.reason)
      const kind = stringField(reason?.kind)
      if (turn !== undefined) {
        const openReasoning = streamingReasoningIndicesByTurn.get(turn)
        if (openReasoning !== undefined) {
          for (const rowIndex of openReasoning) {
            const existing = rows[rowIndex]
            if (existing?.kind === 'reasoning' && existing.running === true) {
              const { running: _running, ...settledReasoning } = existing
              rows[rowIndex] = settledReasoning
            }
          }
          streamingReasoningIndicesByTurn.delete(turn)
        }
        const openTools = runningToolIndicesByTurn.get(turn)
        if (openTools !== undefined) {
          const interruptedTurn = kind === 'aborted' || kind === 'interrupted' || kind === 'error'
          for (const rowIndex of openTools) {
            const existing = rows[rowIndex]
            if (
              existing?.kind === 'tool' &&
              existing.state === 'running' &&
              (existing.preparing === true || interruptedTurn)
            ) {
              const { preparing: _preparing, ...restTool } = existing
              rows[rowIndex] = { ...restTool, state: interruptedTurn ? 'failed' : 'completed' }
            }
          }
          runningToolIndicesByTurn.delete(turn)
        }
      }
      if (kind === 'error') {
        const failure = displayFailure(recordField(reason?.error))
        rows.push({
          ...(failure.code === undefined ? {} : { code: failure.code }),
          kind: 'turn-error',
          message: failure.message,
          ...(sourceSeq === undefined ? {} : { sourceSeq }),
        })
      } else if (kind === 'max-tokens') {
        rows.push({
          kind: 'turn-max-tokens',
          ...(sourceSeq === undefined ? {} : { sourceSeq }),
        })
      }
      continue
    }
  }
  return removedIndices.size === 0 ? rows : rows.filter((_, index) => !removedIndices.has(index))
}

/** Finds the durable start time of the currently open turn for the native running footer. */
export function activeTurnStartedAt(items: readonly SharedEventItem[]): number | undefined {
  const openTurns = new Map<number, number>()
  for (const item of items) {
    const type = stringField(item.event.type)
    const data = recordField(item.event.data) ?? item.event
    const turn = numberField(data.turn)
    if (turn === undefined) continue
    if (type === 'turn/start') {
      const time = numberField(item.event.time)
      if (time !== undefined) openTurns.set(turn, time)
    } else if (type === 'turn/end') openTurns.delete(turn)
  }
  return [...openTurns.values()].at(-1)
}
