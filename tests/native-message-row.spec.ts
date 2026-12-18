import { createElement } from 'react'
import { act, cleanup, render } from './support/native-testing'
import { afterEach, describe, expect, it, vi } from 'vitest'

const dimensions = vi.hoisted(() => ({ width: 402 }))

vi.mock('react-native', () => ({
  View: 'View',
  Text: 'Text',
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  ActivityIndicator: 'ActivityIndicator',
  TextInput: 'TextInput',
  Share: { share: vi.fn(async () => ({ action: 'sharedAction' })) },
  Platform: { OS: 'ios', select: (map: Record<string, unknown>) => map.ios ?? map.default },
  AccessibilityInfo: { announceForAccessibility: vi.fn() },
  useWindowDimensions: () => ({ width: dimensions.width, height: 874, fontScale: 1 }),
  StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
}))
vi.mock('@/theme/hooks', async () => {
  const { themes } = await import('@/theme')
  return {
    useAppTheme: () => themes.light,
    useThemedStyles: (factory: (theme: unknown) => unknown) => factory(themes.light),
  }
})
vi.mock('react-native-gesture-handler', () => ({
  GestureDetector: ({ children }: { children?: unknown }) => children ?? null,
  Gesture: {
    Pan: () => {
      const g: Record<string, () => unknown> = {}
      for (const m of [
        'enabled',
        'activeOffsetX',
        'failOffsetY',
        'minPointers',
        'maxPointers',
        'onStart',
        'onUpdate',
        'onEnd',
        'onFinalize',
      ])
        g[m] = () => g
      return g
    },
    Pinch: () => {
      const g: Record<string, () => unknown> = {}
      for (const m of ['onStart', 'onUpdate', 'onEnd']) g[m] = () => g
      return g
    },
    Tap: () => {
      const g: Record<string, () => unknown> = {}
      for (const m of ['numberOfTaps', 'maxDuration', 'onEnd']) g[m] = () => g
      return g
    },
    Simultaneous: (...gestures: unknown[]) => gestures,
  },
}))
vi.mock('react-native-reanimated', () => ({
  default: { View: 'View' },
  useSharedValue: <T>(initial: T) => ({ value: initial }),
  useAnimatedStyle: (updater: () => object) => updater(),
  withSpring: <T>(target: T) => target,
}))
vi.mock('react-native-worklets', () => ({
  scheduleOnRN: <Args extends unknown[]>(fn: (...args: Args) => unknown, ...args: Args) => fn(...args),
}))
vi.mock('@/components/native-icon', () => ({ NativeIcon: 'Icon' }))
vi.mock('@/components/native-markdown', () => ({ NativeMarkdown: 'Markdown' }))
vi.mock('@/components/native-message-attachments', () => ({ NativeMessageAttachments: () => null }))
vi.mock('@/components/native-message-feedback', () => ({ NativeMessageFeedback: () => null }))
vi.mock('@/components/native-anchored-panel', () => ({
  NativeAnchoredPanel: (props: { open: boolean; children: unknown }) => (props.open ? props.children : null),
}))
vi.mock('@/components/haptics', () => ({ tapFeedback: vi.fn() }))
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn(async () => undefined) }))

import { MessageActions, MessageRow } from '@/components/session-message-row'

afterEach(() => {
  dimensions.width = 402
  return cleanup()
})

describe('MessageRow turn usage presentation', () => {
  const assistantItem = {
    kind: 'assistant' as const,
    text: 'Done.',
    time: new Date(2026, 10, 20, 22, 7).getTime(),
    usage: { totalTokens: 431_000, inputTokens: 400_000, outputTokens: 31_000, calls: 2 },
  }

  it('hides the inline token label below 480pt so the trailing timestamp fits without truncation', async () => {
    dimensions.width = 402
    const renderer = await render(
      createElement(MessageRow, {
        item: assistantItem,
        event: undefined,
        api: undefined,
        sessionId: 's1',
      }),
    )
    const texts = renderer.container
      .queryAll((node) => node.type === 'Text')
      .map((node) => [].concat(node.props.children as never).join(''))
    expect(texts.some((value) => value.includes('用量'))).toBe(false)
    expect(
      renderer.container.queryAll(
        (node) => node.type === 'Pressable' && String(node.props.accessibilityLabel).includes('431K'),
      ),
    ).toHaveLength(1)
    await act(async () => undefined)
  })

  it('keeps the inline token label at tablet/desktop widths (480pt and above)', async () => {
    dimensions.width = 768
    const renderer = await render(
      createElement(MessageRow, {
        item: assistantItem,
        event: undefined,
        api: undefined,
        sessionId: 's1',
      }),
    )
    const texts = renderer.container
      .queryAll((node) => node.type === 'Text')
      .map((node) => [].concat(node.props.children as never).join(''))
    expect(texts.some((value) => value.includes('用量'))).toBe(true)
    await act(async () => undefined)
  })

  it('renders desktop-matching cache, reasoning, and model route breakdown in the usage panel', async () => {
    const { fireEvent } = await import('./support/native-testing')
    const renderer = await render(
      createElement(MessageRow, {
        item: {
          ...assistantItem,
          usage: {
            totalTokens: 1_200,
            inputTokens: 1_000,
            outputTokens: 200,
            cacheReadTokens: 800,
            cacheWriteTokens: 50,
            reasoningTokens: 120,
            calls: 2,
            routes: [{ provider: 'deepseek', model: 'deepseek-reasoner' }],
          },
        },
        event: undefined,
        api: undefined,
        sessionId: 's1',
      }),
    )
    const trigger = renderer.container.queryAll(
      (node) => node.type === 'Pressable' && String(node.props.accessibilityLabel).includes('1.2K'),
    )[0]!
    await act(async () => {
      fireEvent.press(trigger)
    })
    const joined = renderer.container
      .queryAll((node) => node.type === 'Text')
      .map((node) => [].concat(node.props.children as never).join(''))
      .join(' | ')
    expect(joined).toContain('本轮用量')
    expect(joined).toContain('提供方 / 模型')
    expect(joined).toContain('deepseek/deepseek-reasoner')
    expect(joined).toContain('缓存命中')
    expect(joined).toContain('80%')
    expect(joined).toContain('未缓存输入')
    expect(joined).toContain('缓存读取')
    expect(joined).toContain('缓存写入')
    expect(joined).toContain('其中推理')
    expect(joined).toContain('请求次数')
  })
})

describe('MessageActions overflow menu', () => {
  it('consolidates select, share, quote, and branch into the overflow menu', async () => {
    const { fireEvent } = await import('./support/native-testing')
    const onQuote = vi.fn()
    const onBranch = vi.fn()
    const renderer = await render(
      createElement(MessageActions, {
        alignment: 'assistant',
        onBranch,
        onQuote,
        text: 'Hello from assistant',
        time: new Date(2026, 10, 20, 22, 7).getTime(),
      }),
    )

    // Primary copy button is visible; secondary items live inside the overflow menu.
    expect(
      renderer.container.queryAll((n) => n.type === 'Pressable' && n.props.accessibilityLabel === '复制消息'),
    ).toHaveLength(1)
    expect(
      renderer.container.queryAll((n) => n.type === 'Pressable' && n.props.accessibilityLabel === '自由选择文本'),
    ).toHaveLength(0)

    const moreBtn = renderer.container.queryAll(
      (n) => n.type === 'Pressable' && n.props.accessibilityLabel === '更多操作',
    )[0]!
    await act(async () => {
      fireEvent.press(moreBtn)
    })

    expect(
      renderer.container.queryAll((n) => n.type === 'Pressable' && n.props.accessibilityLabel === '自由选择文本'),
    ).toHaveLength(1)
    expect(
      renderer.container.queryAll((n) => n.type === 'Pressable' && n.props.accessibilityLabel === '分享消息'),
    ).toHaveLength(1)
    const quoteOption = renderer.container.queryAll(
      (n) => n.type === 'Pressable' && n.props.accessibilityLabel === '引用这条消息',
    )[0]!
    await act(async () => {
      fireEvent.press(quoteOption)
    })
    expect(onQuote).toHaveBeenCalledTimes(1)

    await act(async () => {
      fireEvent.press(moreBtn)
    })
    const branchOption = renderer.container.queryAll(
      (n) => n.type === 'Pressable' && n.props.accessibilityLabel === '在新对话中分支',
    )[0]!
    await act(async () => {
      fireEvent.press(branchOption)
    })
    expect(onBranch).toHaveBeenCalledTimes(1)
  })

  it('opens NativeSelectTextSheet after menu modal dismissal when selectText is chosen', async () => {
    vi.useFakeTimers()
    try {
      const { fireEvent } = await import('./support/native-testing')
      const renderer = await render(
        createElement(MessageActions, {
          alignment: 'assistant',
          text: 'Selectable paragraph',
        }),
      )
      const moreBtn = renderer.container.queryAll(
        (n) => n.type === 'Pressable' && n.props.accessibilityLabel === '更多操作',
      )[0]!
      await act(async () => {
        fireEvent.press(moreBtn)
      })
      const selectOption = renderer.container.queryAll(
        (n) => n.type === 'Pressable' && n.props.accessibilityLabel === '自由选择文本',
      )[0]!
      await act(async () => {
        fireEvent.press(selectOption)
      })
      // Wait for iOS fade Modal dismissal before presenting NativeSelectTextSheet
      expect(renderer.container.queryAll((n) => n.type === 'TextInput')).toHaveLength(0)
      await act(async () => {
        vi.advanceTimersByTime(300)
      })
      const inputs = renderer.container.queryAll((n) => n.type === 'TextInput')
      expect(inputs).toHaveLength(1)
      expect(inputs[0]?.props.value).toBe('Selectable paragraph')
    } finally {
      vi.useRealTimers()
    }
  })
})
