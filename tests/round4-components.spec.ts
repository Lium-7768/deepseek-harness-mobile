import { createElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from './support/native-testing'

vi.mock('react-native', () => ({
  AccessibilityInfo: { announceForAccessibility: vi.fn() },
  ActivityIndicator: 'ActivityIndicator',
  Linking: { openURL: vi.fn() },
  Modal: 'Modal',
  Platform: { OS: 'ios', select: (map: Record<string, unknown>) => map.ios ?? map.default },
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
  Text: 'Text',
  TextInput: 'TextInput',
  View: 'View',
  useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
}))
vi.mock('@/theme/hooks', async () => {
  const { themes } = await import('@/theme')
  return {
    useAppTheme: () => themes.light,
    useThemedStyles: (factory: (theme: unknown) => unknown) => factory(themes.light),
  }
})
vi.mock('@/components/native-icon', () => ({ NativeIcon: 'Icon' }))
vi.mock('@/components/native-anchored-panel', async () => {
  const { createElement: h } = await import('react')
  return {
    NativeAnchoredPanel: (props: { open: boolean; children: unknown }) =>
      props.open ? h('Panel', null, props.children as never) : null,
  }
})
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn(async () => undefined) }))

import { NativeDrawerAttentionStrip } from '@/components/native-drawer-attention-strip'
import { NativeMarkdown } from '@/components/native-markdown'
import { NativeSessionStarterCard } from '@/components/native-session-starter-card'
import { SessionHeaderActions } from '@/components/session-header-actions'

afterEach(async () => {
  await cleanup()
})

describe('Round 4 mobile UI components', () => {
  it('renders tappable workspace file paths inside NativeMarkdown and forwards raw path:line on press', async () => {
    const opened: string[] = []
    const screen = await render(
      createElement(NativeMarkdown, {
        markdown: '请查看 `src/api/mobile-api.ts:142` 以及普通变量 `useState`。',
        onOpenWorkspacePath: (rawPath: string) => opened.push(rawPath),
      }),
    )
    const fileButton = screen.getByLabelText(/src\/api\/mobile-api\.ts/)
    await fireEvent.press(fileButton)
    expect(opened).toEqual(['src/api/mobile-api.ts:142'])
  })

  it('renders subagents badge in SessionHeaderActions and fires onOpenSubagents', async () => {
    let subagentsOpened = 0
    const screen = await render(
      createElement(SessionHeaderActions, {
        counts: { jobs: 0, runningJobs: 0, subagents: 3, runningSubagents: 1 },
        menu: [],
        onOpenJobs: () => undefined,
        onOpenPending: () => undefined,
        onOpenSubagents: () => {
          subagentsOpened += 1
        },
        pending: 0,
      }),
    )
    const badge = screen.getByLabelText(/3 个子 Agent/)
    await fireEvent.press(badge)
    expect(subagentsOpened).toBe(1)
  })

  it('renders NativeSessionStarterCard quick actions and workspace summary', async () => {
    const actions: string[] = []
    const screen = await render(
      createElement(NativeSessionStarterCard, {
        workspaceDir: '/Users/dev/deepseek-harness-mobile',
        onBrowseFiles: () => actions.push('browse'),
        onInsertMention: () => actions.push('mention'),
        onInsertSlash: () => actions.push('slash'),
        onSetGoal: () => actions.push('goal'),
      }),
    )
    expect(screen.getByText('deepseek-harness-mobile')).toBeTruthy()
    await fireEvent.press(screen.getByLabelText('浏览文件'))
    await fireEvent.press(screen.getByLabelText('插入 @引用'))
    await fireEvent.press(screen.getByLabelText('斜杠指令 /'))
    await fireEvent.press(screen.getByLabelText('设置目标'))
    expect(actions).toEqual(['browse', 'mention', 'slash', 'goal'])
  })

  it('renders NativeDrawerAttentionStrip cards and selects target session on press', async () => {
    const selected: string[] = []
    const screen = await render(
      createElement(NativeDrawerAttentionStrip, {
        archivedSessionIds: new Set<string>(),
        currentSessionId: 's-other',
        onOpenSession: (id: string) => selected.push(id),
        runningSubagents: new Map<string, number>(),
        sessions: [
          {
            sessionId: 's-1',
            title: 'Production Migration',
            pendingInteractions: 1,
            running: true,
            updatedAt: 1000,
          },
        ],
        workspaces: [{ workspaceId: 'ws-1', title: 'DSH Host', sessionIds: ['s-1'] }],
      }),
    )
    expect(screen.getByText('Production Migration')).toBeTruthy()
    const card = screen.getByLabelText('打开会话 Production Migration（1 待处理）')
    await fireEvent.press(card)
    expect(selected).toEqual(['s-1'])
  })
})
