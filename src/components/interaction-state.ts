import type { DshQuestion } from '@/types/mobile'

/** Rendering states for the session-scoped interaction list. */
export type InteractionListState = 'disconnected' | 'invalid-session' | 'loading' | 'error' | 'empty' | 'ready'

/**
 * Selects the visible state for the interaction list without reading UI state.
 * @param input - Connection, route, query, and result facts from the screen.
 * @returns The state whose recovery or empty message should be rendered.
 */
export function interactionListState(input: {
  hasConnection: boolean
  hasSessionId: boolean
  isLoading: boolean
  isError: boolean
  hasItems: boolean
}): InteractionListState {
  if (!input.hasConnection) return 'disconnected'
  if (!input.hasSessionId) return 'invalid-session'
  if (input.isLoading) return 'loading'
  if (input.isError) return 'error'
  return input.hasItems ? 'ready' : 'empty'
}

/** Supplies native accessibility semantics for single- and multi-select answers. */
export function questionOptionAccessibility(input: { multiSelect: boolean; selected: boolean; submitting: boolean }): {
  disabled: boolean
  role: 'checkbox' | 'radio'
  state: { disabled: boolean; selected: boolean }
} {
  return {
    disabled: input.submitting,
    role: input.multiSelect ? 'checkbox' : 'radio',
    state: { disabled: input.submitting, selected: input.selected },
  }
}

export interface ApprovalIntentView {
  id: string
  title: string
  detail?: string
  approveLabel: string
  rejectLabel: string
  approveValue: string
  rejectValue: string
  remember?: { approve: string; reject: string }
  subject?: { name: string; icon?: string }
  isCuaAppAccess: boolean
}

/** Picks the localized string from a Host-provided locale map (`zh` -> `en` -> first entry). */
export function resolveLocalizedIntentText(map: Readonly<Record<string, string>> | undefined): string | undefined {
  if (map === undefined) return undefined
  const zh = map['zh'] ?? map['zh-CN'] ?? map['zh-Hans']
  if (typeof zh === 'string' && zh.trim() !== '') return zh
  if (typeof map.en === 'string' && map.en.trim() !== '') return map.en
  for (const value of Object.values(map)) {
    if (typeof value === 'string' && value.trim() !== '') return value
  }
  return undefined
}

/** Extracts a single blocking approval intent (`kind === 'approval'`) from a question payload, if present. */
export function approvalIntentOf(questions: readonly DshQuestion[]): ApprovalIntentView | undefined {
  if (questions.length !== 1) return undefined
  const question = questions[0]
  const intent = question?.intent
  if (
    question === undefined ||
    intent === undefined ||
    intent.kind !== 'approval' ||
    typeof intent.approve !== 'string' ||
    typeof intent.reject !== 'string'
  ) {
    return undefined
  }
  const title = resolveLocalizedIntentText(intent.display?.question) ?? question.question
  const detail = resolveLocalizedIntentText(intent.display?.detail) ?? question.detail
  const approveLabel = resolveLocalizedIntentText(intent.display?.approve) ?? intent.approve
  return {
    id: question.id,
    title,
    ...(detail === undefined ? {} : { detail }),
    approveLabel,
    rejectLabel: intent.reject,
    approveValue: intent.approve,
    rejectValue: intent.reject,
    ...(intent.remember === undefined ? {} : { remember: intent.remember }),
    ...(intent.subject === undefined ? {} : { subject: intent.subject }),
    isCuaAppAccess: question.id === 'cua-app-access',
  }
}
