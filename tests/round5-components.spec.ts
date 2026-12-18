import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import * as Clipboard from 'expo-clipboard'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from './support/native-testing'

const {
  clipboardState,
  respondSpy,
  shareSpy,
  getLastNotificationResponseAsync,
  addNotificationResponseReceivedListener,
} = vi.hoisted(() => ({
  clipboardState: { hasImage: false, hasString: false, text: '' },
  respondSpy: vi.fn(async () => ({ ok: true })),
  shareSpy: vi.fn(async () => ({ action: 'sharedAction' })),
  getLastNotificationResponseAsync: vi.fn(async () => null),
  addNotificationResponseReceivedListener: vi.fn(() => ({ remove: vi.fn() })),
}))

vi.mock('react-native', () => ({
  AccessibilityInfo: { announceForAccessibility: vi.fn(), isReduceMotionEnabled: () => Promise.resolve(true) },
  ActivityIndicator: 'ActivityIndicator',
  Linking: { openURL: vi.fn() },
  Modal: 'Modal',
  Platform: { OS: 'ios', select: (map: Record<string, unknown>) => map.ios ?? map.default },
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  Share: { share: shareSpy },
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
vi.mock('@/components/native-running-ring', () => ({ NativeRunningRing: 'RunningRing' }))
vi.mock('@/components/native-swipeable-row', async () => {
  const { createElement: h } = await import('react')
  return { NativeSwipeableRow: (props: { children: unknown }) => h('SwipeRow', null, props.children as never) }
})
vi.mock('@/components/native-anchored-panel', async () => {
  const { createElement: h } = await import('react')
  return {
    NativeAnchoredPanel: (props: { open: boolean; children: unknown }) =>
      props.open ? h('Panel', null, props.children as never) : null,
  }
})
vi.mock('expo-clipboard', () => ({
  hasImageAsync: vi.fn(async () => clipboardState.hasImage),
  hasStringAsync: vi.fn(async () => clipboardState.hasString),
  getStringAsync: vi.fn(async () => clipboardState.text),
  setStringAsync: vi.fn(async () => undefined),
}))
vi.mock('expo-file-system', () => ({
  File: class {
    exists = false
    uri = 'file:///tmp/reply.md'
    create() {}
    write() {}
    delete() {}
  },
  Paths: { cache: {} },
}))
vi.mock('expo-sharing', () => ({ isAvailableAsync: vi.fn(async () => false), shareAsync: vi.fn() }))
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: vi.fn(async () => null), setItem: vi.fn(async () => undefined) },
}))
vi.mock('expo-notifications', () => ({
  __esModule: true,
  addNotificationResponseReceivedListener,
  getLastNotificationResponseAsync,
}))
vi.mock('expo-router', () => ({
  router: { push: vi.fn(), replace: vi.fn() },
  usePathname: () => '/workspace',
  useNavigation: () => ({ openDrawer: vi.fn() }),
}))
vi.mock('@/state/completion-notices', () => ({ noteNoticeOpened: vi.fn() }))
vi.mock('@/api/connection-store', () => ({
  clearConnection: vi.fn(),
  loadConnection: vi.fn(),
  saveConnection: vi.fn(),
}))

import { MobileApi } from '@/api/mobile-api'
import { queryKeys } from '@/api/query-keys'
import { NativeComposerAssistBar } from '@/components/native-composer-assist-bar'
import { NativeDiffBlock } from '@/components/native-diff-block'
import { NativeTurnStepperDock } from '@/components/native-turn-stepper-dock'
import { NotificationRouter, resetHandledNotificationResponses } from '@/components/notification-router'
import { SessionItem } from '@/components/session-drawer-items'
import { useComposerDraftStore } from '@/state/composer-drafts'
import { useConnectionStore } from '@/state/connection'

beforeEach(() => {
  clipboardState.hasImage = false
  clipboardState.hasString = false
  clipboardState.text = ''
  resetHandledNotificationResponses()
  vi.clearAllMocks()
})

afterEach(async () => {
  await cleanup()
})

describe('Round 5 mobile UI components', () => {
  it('renders NativeDiffBlock with line numbers, tappable file path, and full-screen diff review sheet citation', async () => {
    const openedFiles: string[] = []
    useComposerDraftStore.getState().setDraft('sess-diff', '')
    const screen = await render(
      createElement(NativeDiffBlock, {
        change: {
          path: 'src/app.ts',
          added: 1,
          removed: 1,
          lines: [
            { kind: 'context', text: 'import React from "react"' },
            { kind: 'removed', text: 'const oldVal = 1' },
            { kind: 'added', text: 'const newVal = 2' },
          ],
        },
        draftScope: 'sess-diff',
        onOpenFile: (p: string) => openedFiles.push(p),
      }),
    )

    await fireEvent.press(screen.getByLabelText('预览文件 src/app.ts'))
    expect(openedFiles).toEqual(['src/app.ts'])

    await fireEvent.press(screen.getByLabelText('全屏查看变更'))
    const citeBtn = screen.getByLabelText('引用到对话')
    await fireEvent.press(citeBtn)
    expect(useComposerDraftStore.getState().drafts['sess-diff']).toContain('@src/app.ts:2')
  })

  it('renders NativeTurnStepperDock and steps backwards through user prompt turns then returns to latest', async () => {
    const jumped: Array<{ entryKey: string; invertedIndex: number }> = []
    let returned = 0
    const invertedEntries = [
      { key: 'a2', gap: 'none' as const, row: { kind: 'assistant' as const, id: 'a2', text: 'latest reply' } },
      { key: 'u2', gap: 'turn' as const, row: { kind: 'user' as const, id: 'u2', text: 'second question' } },
      { key: 'u1', gap: 'turn' as const, row: { kind: 'user' as const, id: 'u1', text: 'first question' } },
    ]
    const screen = await render(
      createElement(NativeTurnStepperDock, {
        invertedEntries: invertedEntries as never,
        onJumpToEntry: (t) => jumped.push(t),
        onReturnToLatest: () => {
          returned += 1
        },
        unreadBadge: '3',
        visible: true,
      }),
    )

    await fireEvent.press(screen.getByLabelText('跳到上一轮提问'))
    expect(jumped[0]).toEqual({ entryKey: 'u2', invertedIndex: 1 })
    await fireEvent.press(screen.getByLabelText('跳到上一轮提问'))
    expect(jumped[1]).toEqual({ entryKey: 'u1', invertedIndex: 2 })

    await fireEvent.press(screen.getByLabelText(/返回最新消息/))
    expect(returned).toBe(1)
  })

  it('surfaces smart clipboard paste chips and quick prompt chips in NativeComposerAssistBar when focused', async () => {
    clipboardState.hasImage = true
    clipboardState.hasString = true
    clipboardState.text = 'TypeError: Cannot read properties of undefined'
    const inserted: string[] = []
    let pastedImages = 0

    const screen = await render(
      createElement(NativeComposerAssistBar, {
        disabled: false,
        focused: true,
        hasText: false,
        onInsertText: (s) => inserted.push(s),
        onPasteImage: async () => {
          pastedImages += 1
        },
      }),
    )
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10))
    })

    await fireEvent.press(screen.getByLabelText('粘贴截图'))
    expect(pastedImages).toBe(1)

    await fireEvent.press(screen.getByLabelText('粘贴为代码块'))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
    expect(inserted[0]).toContain('```\nTypeError: Cannot read properties of undefined\n```')

    await fireEvent.press(screen.getByLabelText('跑测试并修复'))
    expect(inserted[1]).toContain('运行相关测试')

    const withText = await render(
      createElement(NativeComposerAssistBar, {
        disabled: false,
        focused: true,
        hasText: true,
        onInsertText: (s) => inserted.push(s),
        onPasteImage: async () => undefined,
      }),
    )
    expect(withText.getByLabelText('粘贴截图')).toBeDefined()
    expect(withText.getByLabelText('粘贴为代码块')).toBeDefined()
    expect(Clipboard.hasImageAsync).not.toHaveBeenCalled()
    expect(Clipboard.hasStringAsync).not.toHaveBeenCalled()
  })

  it('renders pending approval count pill on SessionItem in the drawer', async () => {
    const screen = await render(
      createElement(SessionItem, {
        onArchive: () => undefined,
        onCopyId: () => undefined,
        onExport: () => undefined,
        onFork: () => undefined,
        onPress: () => undefined,
        onRename: () => undefined,
        onRestore: () => undefined,
        onTogglePin: () => undefined,
        selected: false,
        session: {
          sessionId: 'sess-pending',
          title: 'Deploy Production',
          updatedAt: Date.now(),
          running: true,
          pendingInteractions: 2,
        },
      }),
    )

    const badges = screen.getAllByLabelText('2 待审批')
    expect(badges.length).toBeGreaterThanOrEqual(1)
  })

  it('invalidates sessionInteractions and sessionList queries immediately upon notification quick-approval', async () => {
    vi.spyOn(MobileApi.prototype, 'respondToInteraction').mockImplementation(respondSpy as never)
    useConnectionStore.setState({
      connection: { gatewayUrl: 'https://desktop.test', deviceId: 'iphone-1', accessToken: 'tok' },
      initialized: true,
    })
    getLastNotificationResponseAsync.mockResolvedValueOnce({
      actionIdentifier: 'approve_once',
      notification: {
        date: 1_700_000_010_000,
        request: {
          identifier: 'interaction:sess-9:rpc-42',
          content: { data: { sessionId: 'sess-9', rpcId: 'rpc-42', approvalId: 'app-1' } },
        },
      },
    } as never)

    const client = new QueryClient()
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries')

    await render(createElement(QueryClientProvider, { client }, createElement(NotificationRouter)))
    await act(async () => {
      for (let i = 0; i < 6; i += 1) await new Promise((resolve) => setTimeout(resolve, 5))
    })

    expect(respondSpy).toHaveBeenCalledTimes(1)
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.sessionInteractions('sess-9') })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.sessionList('https://desktop.test', 'iphone-1') })
  })
})
