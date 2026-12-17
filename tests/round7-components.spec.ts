import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from './support/native-testing'

const clipboardSetSpy = vi.hoisted(() => vi.fn(async () => undefined))
const alertSpy = vi.hoisted(() => vi.fn())

vi.mock('react-native', () => ({
  AccessibilityInfo: { announceForAccessibility: vi.fn(), isReduceMotionEnabled: () => Promise.resolve(true) },
  ActivityIndicator: 'ActivityIndicator',
  Alert: { alert: alertSpy },
  Keyboard: { dismiss: vi.fn() },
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
vi.mock('expo-clipboard', () => ({
  setStringAsync: clipboardSetSpy,
}))
vi.mock('@shopify/flash-list', async () => {
  const { createElement: h } = await import('react')
  return {
    FlashList: (props: {
      data: readonly unknown[]
      renderItem: (info: { item: unknown; index: number }) => unknown
      ListEmptyComponent?: unknown
      ListHeaderComponent?: unknown
    }) =>
      h(
        'FlashList',
        null,
        props.ListHeaderComponent as never,
        props.data.length === 0
          ? (props.ListEmptyComponent as never)
          : props.data.map((item, index) =>
              h('FlashCell', { key: String(index) }, props.renderItem({ item, index }) as never),
            ),
      ),
  }
})
vi.mock('@/theme/hooks', async () => {
  const { themes } = await import('@/theme')
  return {
    useAppTheme: () => themes.light,
    useThemedStyles: (factory: (theme: unknown) => unknown) => factory(themes.light),
  }
})
vi.mock('@/components/native-icon', () => ({ NativeIcon: 'Icon' }))
vi.mock('@/components/native-running-ring', () => ({ NativeRunningRing: 'RunningRing' }))
vi.mock('@/components/native-anchored-panel', async () => {
  const { createElement: h } = await import('react')
  return {
    NativeAnchoredPanel: (props: { open: boolean; children: unknown }) =>
      props.open ? h('Panel', null, props.children as never) : null,
  }
})

import type { MobileApi } from '@/api/mobile-api'
import { parseBlocks } from '@/components/markdown-blocks'
import { NativeDiffPreviewSheet } from '@/components/native-diff-preview-sheet'
import { NativeJobOutputSheet } from '@/components/native-job-output-sheet'
import { NativeModelDirectory } from '@/components/native-model-directory'
import { NativeSessionCatalogSheet } from '@/components/native-session-catalog-sheet'
import { NativeTablePreviewSheet } from '@/components/native-table-preview-sheet'
import { NativeTodoDock } from '@/components/native-todo-dock'
import { useComposerDraftStore } from '@/state/composer-drafts'
import { useRecentModelsStore } from '@/state/recent-models'

beforeEach(() => {
  clipboardSetSpy.mockClear()
  alertSpy.mockClear()
  useComposerDraftStore.setState({ drafts: {} })
  useRecentModelsStore.getState().clearRecentModels()
})
afterEach(cleanup)

describe('Round 7 native components', () => {
  it('terminates a running background job after confirmation in NativeJobOutputSheet', async () => {
    const killJob = vi.fn(async () => ({ ok: true }))
    const sessionJobOutput = vi.fn(async () => ({ status: 'running', output: 'building...', truncated: false }))
    const onJobKilled = vi.fn()
    const api = { killJob, sessionJobOutput } as unknown as MobileApi

    const renderer = await render(
      createElement(NativeJobOutputSheet, {
        api,
        job: { id: 'job-9', kind: 'shell', label: 'pnpm build', startedAt: 1_700_000_000_000, status: 'running' },
        onClose: vi.fn(),
        onJobKilled,
        sessionId: 'sess-job',
      }),
    )
    const killBtn = renderer.container.queryAll((n) => n.props.accessibilityLabel === '终止任务')[0]!
    expect(killBtn).toBeDefined()
    await act(async () => {
      fireEvent.press(killBtn)
    })
    expect(alertSpy).toHaveBeenCalledTimes(1)
    const buttons = alertSpy.mock.calls[0]?.[2] as Array<{ style?: string; onPress?: () => void }>
    const destructive = buttons.find((b) => b.style === 'destructive')
    await act(async () => {
      destructive?.onPress?.()
    })
    expect(killJob).toHaveBeenCalledWith('sess-job', 'job-9')
    expect(onJobKilled).toHaveBeenCalledTimes(1)
  })

  it('exposes inline stop for running subagents in NativeSessionCatalogSheet', async () => {
    const onInterruptSubagent = vi.fn()
    const runningSub = {
      activity: 'running' as const,
      id: 'child-1',
      kind: 'child' as const,
      label: 'Audit worker',
      mode: 'continuable' as const,
    }
    const renderer = await render(
      createElement(NativeSessionCatalogSheet, {
        jobs: [],
        onClose: vi.fn(),
        onInterruptSubagent,
        onOpenSubagent: vi.fn(),
        open: true,
        subagents: [runningSub],
      }),
    )
    const stopBtn = renderer.container.queryAll((n) => n.props.accessibilityLabel === '停止子 Agent')[0]!
    expect(stopBtn).toBeDefined()
    await act(async () => {
      fireEvent.press(stopBtn)
    })
    expect(onInterruptSubagent).toHaveBeenCalledWith(runningSub)
  })

  it('filters table rows, copies GFM Markdown, and cites Markdown table into composer draft', async () => {
    const onClose = vi.fn()
    const block = parseBlocks('| Name | Score |\n| --- | --- |\n| Alpha | 98 |\n| Beta | 75 |')[0]!
    const renderer = await render(
      createElement(NativeTablePreviewSheet, {
        block: block as never,
        onClose,
        open: true,
        sessionId: 'sess-tbl',
      }),
    )
    const copyMdBtn = renderer.container.queryAll((n) => n.props.accessibilityLabel === '复制 Markdown 表格')[0]!
    await act(async () => {
      fireEvent.press(copyMdBtn)
    })
    expect(clipboardSetSpy).toHaveBeenCalledWith(expect.stringContaining('| Name | Score |'))

    const filterToggle = renderer.container.queryAll((n) => n.props.accessibilityLabel === '筛选表格行…')[0]!
    await act(async () => {
      fireEvent.press(filterToggle)
    })
    const input = renderer.container.queryAll((n) => n.type === 'TextInput')[0]!
    await act(async () => {
      input.props.onChangeText('Beta')
    })
    const citeBtn = renderer.container.queryAll((n) => n.props.accessibilityLabel === '引用表格到对话')[0]!
    await act(async () => {
      fireEvent.press(citeBtn)
    })
    const draft = useComposerDraftStore.getState().drafts['sess-tbl'] ?? ''
    expect(draft).toContain('| Beta | 75 |')
    expect(draft).not.toContain('| Alpha | 98 |')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('navigates diff hunks and filters diff lines in NativeDiffPreviewSheet', async () => {
    const renderer = await render(
      createElement(NativeDiffPreviewSheet, {
        change: {
          added: 2,
          removed: 1,
          path: 'src/worker.ts',
          lines: [
            { kind: 'context', text: 'import a from "a"' },
            { kind: 'removed', text: 'const oldOne = 1' },
            { kind: 'added', text: 'const newOne = 2' },
            { kind: 'context', text: 'function run() {}' },
            { kind: 'added', text: 'export { newOne }' },
          ],
        },
        onClose: vi.fn(),
        open: true,
      }),
    )
    const nextHunkBtn = renderer.container.queryAll((n) => n.props.accessibilityLabel === '下一处变更')[0]!
    expect(nextHunkBtn).toBeDefined()
    await act(async () => {
      fireEvent.press(nextHunkBtn)
    })
    const texts = renderer.container.queryAll((n) => n.type === 'Text').map((n) => n.children.join(''))
    expect(texts).toContain('第 2/2 处')

    const searchBtn = renderer.container.queryAll((n) => n.props.accessibilityLabel === '变更内查找')[0]!
    await act(async () => {
      fireEvent.press(searchBtn)
    })
    const input = renderer.container.queryAll((n) => n.type === 'TextInput')[0]!
    await act(async () => {
      input.props.onChangeText('nonexistent_token_xyz')
    })
    const afterTexts = renderer.container.queryAll((n) => n.type === 'Text').map((n) => n.children.join(''))
    expect(afterTexts).toContain('无匹配变更行')
  })

  it('renders recent model quick-switch chips in NativeModelDirectory and selects in one tap', async () => {
    useRecentModelsStore.getState().recordRecentModel({ provider: 'p2', model: 'm-pro' })
    const onSelect = vi.fn()
    const renderer = await render(
      createElement(NativeModelDirectory, {
        disabled: false,
        groups: [
          { id: 'p1', name: 'DeepSeek', models: [{ id: 'm-chat', name: 'Chat' }] },
          { id: 'p2', name: 'Gemini', models: [{ id: 'm-pro', name: '2.5 Pro' }] },
        ],
        loading: false,
        onBack: vi.fn(),
        onSelect,
        selection: { provider: 'p1', model: 'm-chat' },
        status: null,
      }),
    )
    const chip = renderer.container.queryAll((n) => n.props.accessibilityLabel === '最近使用：2.5 Pro · Gemini')[0]!
    expect(chip).toBeDefined()
    await act(async () => {
      fireEvent.press(chip)
    })
    expect(onSelect).toHaveBeenCalledWith({ provider: 'p2', model: 'm-pro' })
  })

  it('cites incomplete tasks into composer draft from expanded NativeTodoDock', async () => {
    const renderer = await render(
      createElement(NativeTodoDock, {
        sessionId: 'sess-todo',
        todos: [
          { content: 'Done task', status: 'completed' },
          { content: 'Pending migration', status: 'pending' },
        ],
      }),
    )
    const headerBtn = renderer.container.queryAll((n) => n.props.accessibilityRole === 'button')[0]!
    await act(async () => {
      fireEvent.press(headerBtn)
    })
    const citeBtn = renderer.container.queryAll((n) => n.props.accessibilityLabel === '引用未完成项')[0]!
    expect(citeBtn).toBeDefined()
    await act(async () => {
      fireEvent.press(citeBtn)
    })
    expect(useComposerDraftStore.getState().drafts['sess-todo']).toContain('- [ ] Pending migration')
  })
})
