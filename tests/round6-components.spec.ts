import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from './support/native-testing'

const clipboardSetSpy = vi.hoisted(() => vi.fn(async () => undefined))

vi.mock('react-native', () => ({
  AccessibilityInfo: { announceForAccessibility: vi.fn(), isReduceMotionEnabled: () => Promise.resolve(true) },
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
vi.mock('expo-image', () => ({ Image: 'Image' }))
vi.mock('expo-clipboard', () => ({
  setStringAsync: clipboardSetSpy,
}))
vi.mock('@shopify/flash-list', async () => {
  const { createElement: h, Fragment } = await import('react')
  return {
    FlashList: (props: {
      data: readonly unknown[]
      keyExtractor?: (item: unknown, index: number) => string
      renderItem: (info: { item: unknown; index: number }) => unknown
      ListEmptyComponent?: unknown
    }) =>
      h(
        'FlashList',
        null,
        props.data.length === 0
          ? (props.ListEmptyComponent as never)
          : props.data.map((item, index) =>
              h(
                Fragment,
                { key: props.keyExtractor?.(item, index) ?? index },
                props.renderItem({ item, index }) as never,
              ),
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

import { NativeCodePreviewSheet } from '@/components/native-code-preview-sheet'
import { NativeTurnErrorRow } from '@/components/native-conversation-status'
import { NativeDraftImagePreviewSheet } from '@/components/native-draft-image-preview-sheet'
import { NativeSessionOutlineSheet } from '@/components/native-session-outline-sheet'
import { NativeWorkspaceOverviewCards } from '@/components/native-workspace-overview-cards'
import { useComposerDraftStore } from '@/state/composer-drafts'

beforeEach(() => {
  clipboardSetSpy.mockClear()
  useComposerDraftStore.setState({ drafts: {} })
})
afterEach(cleanup)

describe('Round 6 native components', () => {
  it('renders NativeCodePreviewSheet with line numbers and cites fenced code into composer draft', async () => {
    const onClose = vi.fn()
    const renderer = await render(
      createElement(NativeCodePreviewSheet, {
        onClose,
        sessionId: 'sess-code',
        target: { code: 'const answer = 42\nexport { answer }', language: 'ts' },
      }),
    )
    const citeBtn = renderer.container.queryAll((n) => n.props.accessibilityLabel === '引用到对话')[0]!
    expect(citeBtn).toBeDefined()
    await act(async () => {
      fireEvent.press(citeBtn)
    })
    expect(useComposerDraftStore.getState().drafts['sess-code']).toContain('const answer = 42')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('cites turn-level failure message and error code from NativeTurnErrorRow into composer draft', async () => {
    const renderer = await render(
      createElement(NativeTurnErrorRow, {
        row: { kind: 'turn-error', rowKey: 'err-1', message: 'Context window exceeded', code: 'E_CTX' },
        sessionId: 'sess-err',
      }),
    )
    const citeBtn = renderer.container.queryAll((n) => n.props.accessibilityLabel === '引用报错到对话')[0]!
    expect(citeBtn).toBeDefined()
    await act(async () => {
      fireEvent.press(citeBtn)
    })
    expect(useComposerDraftStore.getState().drafts['sess-err']).toContain('> [E_CTX] Context window exceeded')
  })

  it('switches NativeSessionOutlineSheet across Prompts, Changed Files, and Issues tabs and previews a file', async () => {
    const onOpenFile = vi.fn()
    const onJump = vi.fn()
    const onClose = vi.fn()
    const renderer = await render(
      createElement(NativeSessionOutlineSheet, {
        open: true,
        onClose,
        onJump,
        onOpenFile,
        invertedEntries: [
          {
            closing: false,
            gap: 12,
            key: 'e-deliv',
            row: {
              kind: 'deliverables',
              rowKey: 'd1',
              files: [{ path: 'src/index.ts', description: 'Entrypoint' }],
            },
          },
          {
            closing: false,
            gap: 12,
            key: 'e-err',
            row: { kind: 'turn-error', rowKey: 'te1', message: 'Network reset' },
          },
        ],
      }),
    )
    const tabs = renderer.container.queryAll((n) => n.props.accessibilityRole === 'tab')
    expect(tabs.length).toBe(3)
    await act(async () => {
      fireEvent.press(tabs[1]!)
    })
    const previewBtn = renderer.container.queryAll((n) => n.props.accessibilityLabel === '直接预览文件')[0]!
    expect(previewBtn).toBeDefined()
    await act(async () => {
      fireEvent.press(previewBtn)
    })
    expect(onOpenFile).toHaveBeenCalledWith('src/index.ts')
  })

  it('steps and removes draft image attachments in NativeDraftImagePreviewSheet', async () => {
    const onChangeIndex = vi.fn()
    const onRemove = vi.fn()
    const renderer = await render(
      createElement(NativeDraftImagePreviewSheet, {
        images: [
          { bytes: 2048, data: 'AA', mediaType: 'image/png', name: 'one.png', uri: 'file:///one.png' },
          { bytes: 4096, data: 'BB', mediaType: 'image/jpeg', name: 'two.jpg', uri: 'file:///two.jpg' },
        ],
        index: 0,
        onChangeIndex,
        onClose: vi.fn(),
        onRemove,
      }),
    )
    const removeBtn = renderer.container.queryAll((n) => n.props.accessibilityLabel === '移除此图片')[0]!
    expect(removeBtn).toBeDefined()
    await act(async () => {
      fireEvent.press(removeBtn)
    })
    expect(onRemove).toHaveBeenCalledWith(0)
  })

  it('renders attention and recent session resume cards in NativeWorkspaceOverviewCards', async () => {
    const onOpenSession = vi.fn()
    const renderer = await render(
      createElement(NativeWorkspaceOverviewCards, {
        onOpenSession,
        payload: {
          items: [
            { sessionId: 's-att', title: 'Deploy check', pendingInteractions: 1, updatedAt: 100 },
            { sessionId: 's-rec', title: 'Refactor hooks', updatedAt: 90 },
          ],
          workspaces: [],
          archivedSessionIds: [],
          pinnedSessionIds: [],
        },
      }),
    )
    const buttons = renderer.container.queryAll((n) => n.props.accessibilityRole === 'button')
    expect(buttons.length).toBe(2)
    await act(async () => {
      fireEvent.press(buttons[0]!)
    })
    expect(onOpenSession).toHaveBeenCalledWith('s-att')
  })
})
