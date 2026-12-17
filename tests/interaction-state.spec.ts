import { describe, expect, it } from 'vitest'
import {
  approvalIntentOf,
  interactionListState,
  questionOptionAccessibility,
} from '../src/components/interaction-state.ts'

describe('interactionListState', () => {
  it('prioritizes connection and route failures before query state', () => {
    expect(
      interactionListState({
        hasConnection: false,
        hasSessionId: false,
        isLoading: true,
        isError: true,
        hasItems: false,
      }),
    ).toBe('disconnected')
    expect(
      interactionListState({
        hasConnection: true,
        hasSessionId: false,
        isLoading: true,
        isError: true,
        hasItems: false,
      }),
    ).toBe('invalid-session')
  })

  it('exposes loading and retry states', () => {
    expect(
      interactionListState({
        hasConnection: true,
        hasSessionId: true,
        isLoading: true,
        isError: false,
        hasItems: false,
      }),
    ).toBe('loading')
    expect(
      interactionListState({
        hasConnection: true,
        hasSessionId: true,
        isLoading: false,
        isError: true,
        hasItems: false,
      }),
    ).toBe('error')
  })

  it('distinguishes an empty list from loaded interactions', () => {
    expect(
      interactionListState({
        hasConnection: true,
        hasSessionId: true,
        isLoading: false,
        isError: false,
        hasItems: false,
      }),
    ).toBe('empty')
    expect(
      interactionListState({
        hasConnection: true,
        hasSessionId: true,
        isLoading: false,
        isError: false,
        hasItems: true,
      }),
    ).toBe('ready')
  })

  it('exposes radio or checkbox state and locks options while submitting', () => {
    expect(questionOptionAccessibility({ multiSelect: false, selected: true, submitting: false })).toEqual({
      disabled: false,
      role: 'radio',
      state: { disabled: false, selected: true },
    })
    expect(questionOptionAccessibility({ multiSelect: true, selected: false, submitting: true })).toEqual({
      disabled: true,
      role: 'checkbox',
      state: { disabled: true, selected: false },
    })
  })

  it('extracts approval intent for CUA application and system-input prompts', () => {
    const view = approvalIntentOf([
      {
        id: 'cua-app-access',
        question: 'Allow access to Notes?',
        detail: 'Agent wants to control Notes.',
        options: [{ label: 'Allow' }, { label: 'Always Allow' }, { label: 'Deny' }],
        intent: {
          kind: 'approval',
          approve: 'Allow',
          reject: 'Deny',
          remember: { approve: 'Always Allow', reject: 'Always Deny' },
          subject: { name: 'Notes' },
          display: {
            question: { en: 'Allow access to Notes?', zh: '允许操作「备忘录」吗？' },
            detail: { en: 'Agent wants to control Notes.', zh: '智能体请求查看并操作此应用。' },
            approve: { en: 'Allow', zh: '允许' },
          },
        },
      },
    ])
    expect(view).toEqual({
      id: 'cua-app-access',
      title: '允许操作「备忘录」吗？',
      detail: '智能体请求查看并操作此应用。',
      approveLabel: '允许',
      rejectLabel: 'Deny',
      approveValue: 'Allow',
      rejectValue: 'Deny',
      remember: { approve: 'Always Allow', reject: 'Always Deny' },
      subject: { name: 'Notes' },
      isCuaAppAccess: true,
    })

    expect(
      approvalIntentOf([
        {
          id: 'q1',
          question: 'Pick one',
          options: [{ label: 'A' }],
        },
      ]),
    ).toBeUndefined()
  })
})
