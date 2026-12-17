import { describe, expect, it, vi } from 'vitest'

const shareMock = vi.hoisted(() => vi.fn(async () => ({ action: 'sharedAction' })))
const storageMap = vi.hoisted(() => new Map<string, string>())

vi.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator',
  Alert: { alert: vi.fn() },
  Modal: 'Modal',
  Platform: { OS: 'ios', select: (map: Record<string, unknown>) => map.ios ?? map.default },
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  Share: { share: shareMock },
  StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
  Text: 'Text',
  TextInput: 'TextInput',
  View: 'View',
  useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
}))
vi.mock('@/components/native-icon', () => ({ NativeIcon: 'NativeIcon' }))
vi.mock('expo-clipboard', () => ({
  hasImageAsync: vi.fn(async () => false),
  hasStringAsync: vi.fn(async () => false),
  getStringAsync: vi.fn(async () => ''),
  setStringAsync: vi.fn(async () => undefined),
}))
vi.mock('expo-file-system', () => ({
  File: class {
    exists = true
    uri = 'file:///tmp/dsh-reply.md'
    create() {}
    write() {}
    delete() {}
  },
  Paths: { cache: {} },
}))
vi.mock('expo-sharing', () => ({
  isAvailableAsync: vi.fn(async () => true),
  shareAsync: vi.fn(async () => undefined),
}))
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async (k: string) => storageMap.get(k) ?? null),
    setItem: vi.fn(async (k: string, v: string) => {
      storageMap.set(k, v)
    }),
  },
}))
vi.mock('expo-router', () => ({ router: { push: vi.fn(), replace: vi.fn() }, useLocalSearchParams: () => ({}) }))
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}))
vi.mock('@shopify/flash-list', () => ({ FlashList: 'FlashList' }))
vi.mock('expo-keep-awake', () => ({ activateKeepAwakeAsync: vi.fn(), deactivateKeepAwake: vi.fn() }))

import { stepPromptCursor } from '@/components/native-turn-stepper-dock'
import { formatToolChangeAsPatch, numberDiffLines } from '@/components/tool-diff-logic'
import { connectionBannerState, shouldShowOfflineBar } from '@/components/workspace-shell-logic'
import { MESSAGE_SHARE_FILE_THRESHOLD_BYTES, messageShareMode, shareAssistantMessage } from '@/export/message-share'
import { extractLatestSubagentAnswer } from '@/features/subagent/subagent-logic'
import { builtinQuickPrompts, useQuickPromptsStore, wrapTextAsCodeBlock } from '@/state/quick-prompts'

describe('Round 5 UX logic & state modules', () => {
  it('numbers diff lines across context/removed/added rows and formats unified patches', () => {
    const lines = [
      { kind: 'context' as const, text: 'const a = 1' },
      { kind: 'removed' as const, text: 'const b = 2' },
      { kind: 'added' as const, text: 'const b = 3' },
      { kind: 'added' as const, text: 'const c = 4' },
      { kind: 'context' as const, text: 'export { a, b }' },
    ]
    const numbered = numberDiffLines(lines)
    expect(numbered).toEqual([
      { kind: 'context', text: 'const a = 1', oldLine: 1, newLine: 1 },
      { kind: 'removed', text: 'const b = 2', oldLine: 2 },
      { kind: 'added', text: 'const b = 3', newLine: 2 },
      { kind: 'added', text: 'const c = 4', newLine: 3 },
      { kind: 'context', text: 'export { a, b }', oldLine: 3, newLine: 4 },
    ])

    const patch = formatToolChangeAsPatch({ path: 'src/index.ts', added: 2, removed: 1, lines })
    expect(patch).toBe(
      [
        '--- a/src/index.ts',
        '+++ b/src/index.ts',
        ' const a = 1',
        '-const b = 2',
        '+const b = 3',
        '+const c = 4',
        ' export { a, b }',
      ].join('\n'),
    )
  })

  it('extracts the latest non-empty assistant answer from subagent entries including turn groups', () => {
    const entries = [
      { key: 'u1', gap: 'none' as const, row: { kind: 'user' as const, id: '1', text: 'inspect repo' } },
      {
        key: 't1',
        gap: 'turn' as const,
        row: {
          kind: 'turn' as const,
          id: 't1',
          title: 'Turn',
          rows: [
            {
              kind: 'process' as const,
              activity: 'thinking' as const,
              activities: [],
              running: false,
              rowKey: 'p1',
              title: 'Step',
              rows: [
                { kind: 'assistant' as const, text: '初步检查完成' },
                { kind: 'assistant' as const, text: '最终结论：无需迁移数据库' },
              ],
            },
          ],
        },
      },
    ]
    expect(extractLatestSubagentAnswer(entries as never)).toBe('最终结论：无需迁移数据库')
    expect(extractLatestSubagentAnswer([])).toBeUndefined()
  })

  it('steps prompt cursor backwards through user turns and resets when advancing past the newest turn', () => {
    const prompts = [
      { entryKey: 'p0', invertedIndex: 8, kind: 'user' as const, preview: 'first' },
      { entryKey: 'p1', invertedIndex: 4, kind: 'user' as const, preview: 'second' },
      { entryKey: 'p2', invertedIndex: 1, kind: 'user' as const, preview: 'third' },
    ]
    expect(stepPromptCursor(prompts, undefined, -1)).toBe(2)
    expect(stepPromptCursor(prompts, 2, -1)).toBe(1)
    expect(stepPromptCursor(prompts, 1, -1)).toBe(0)
    expect(stepPromptCursor(prompts, 0, -1)).toBe(0)
    expect(stepPromptCursor(prompts, 1, 1)).toBe(2)
    expect(stepPromptCursor(prompts, 2, 1)).toBeUndefined()
  })

  it('wraps clipboard snippets in widening Markdown code fences and persists custom quick prompts', async () => {
    expect(wrapTextAsCodeBlock('   ')).toBe('')
    expect(wrapTextAsCodeBlock('Error: boom\n  at main.ts:12')).toBe('```\nError: boom\n  at main.ts:12\n```\n')
    expect(wrapTextAsCodeBlock('here is ```nested``` fence')).toBe('````\nhere is ```nested``` fence\n````\n')

    expect(builtinQuickPrompts().length).toBeGreaterThanOrEqual(5)
    useQuickPromptsStore.setState({ customItems: [], hydrated: false })
    await useQuickPromptsStore.getState().addPrompt('代码审查', '请严格按项目规范做 code review。')
    expect(useQuickPromptsStore.getState().customItems).toHaveLength(1)
    expect(useQuickPromptsStore.getState().customItems[0]?.label).toBe('代码审查')

    const savedId = useQuickPromptsStore.getState().customItems[0]!.id
    useQuickPromptsStore.setState({ customItems: [], hydrated: false })
    await useQuickPromptsStore.getState().hydrate()
    expect(useQuickPromptsStore.getState().customItems).toHaveLength(1)

    await useQuickPromptsStore.getState().removePrompt(savedId)
    expect(useQuickPromptsStore.getState().customItems).toHaveLength(0)
  })

  it('chooses inline text vs .md file share mode by byte length and invokes native Share', async () => {
    expect(messageShareMode('   ')).toBe('empty')
    expect(messageShareMode('简短回复')).toBe('text')
    expect(messageShareMode('x'.repeat(MESSAGE_SHARE_FILE_THRESHOLD_BYTES + 16))).toBe('file')

    await shareAssistantMessage('分享这段总结')
    expect(shareMock).toHaveBeenCalledWith({ message: '分享这段总结' })
  })

  it('classifies connection banner states while preserving shouldShowOfflineBar contract', () => {
    expect(shouldShowOfflineBar({ hasConnection: true, status: 'connecting' })).toBe(false)
    expect(shouldShowOfflineBar({ hasConnection: true, status: 'disconnected' })).toBe(true)

    expect(connectionBannerState({ hasConnection: false, status: 'disconnected' })).toBe('hidden')
    expect(connectionBannerState({ hasConnection: true, status: 'connected', syncing: false })).toBe('hidden')
    expect(connectionBannerState({ hasConnection: true, status: 'connected', syncing: true })).toBe('syncing')
    expect(connectionBannerState({ hasConnection: true, status: 'connecting', syncing: false })).toBe('connecting')
    expect(connectionBannerState({ hasConnection: true, status: 'disconnected', syncing: true })).toBe('offline')
  })
})
