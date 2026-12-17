import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'

vi.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator',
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
vi.mock('@/components/native-icon', () => ({ NativeIcon: 'NativeIcon' }))
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn(async () => undefined) }))
vi.mock('expo-secure-store', () => ({
  getItemAsync: vi.fn(async () => null),
  setItemAsync: vi.fn(async () => undefined),
  deleteItemAsync: vi.fn(async () => undefined),
}))
vi.mock('expo-router', () => ({ router: { push: vi.fn(), replace: vi.fn() } }))
vi.mock('expo-file-system', () => ({ File: class {}, Paths: { cache: { list: () => [] } } }))
vi.mock('expo-sharing', () => ({ isAvailableAsync: vi.fn(async () => false), shareAsync: vi.fn() }))
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: vi.fn(async () => null), setItem: vi.fn(async () => undefined) },
}))
vi.mock('@/state/completion-notices', () => ({
  noteInteractionRequested: vi.fn(async () => undefined),
  noteSessionRead: vi.fn(),
}))
vi.mock('@/export/session-log-share', () => ({ shareSessionLog: vi.fn() }))

import { queryKeys } from '@/api/query-keys'
import { highlightCode, inferCodeLanguageFromPath, splitHighlightedLines } from '@/components/code-highlighting'
import { parseBlocks, tableLayout } from '@/components/markdown-blocks'
import { appendWorkspaceReferenceToDraft, parseWorkspaceInlineCodePath } from '@/components/markdown-inline-path'
import { tableToTsv } from '@/components/markdown-table-logic'
import { buildDrawerAttentionItems } from '@/components/native-drawer-attention-strip'
import { isHighRiskApprovalReason } from '@/components/native-inline-interaction-dock'
import { stepFindMatchIndex } from '@/components/native-session-find-bar'
import { formatWorkspaceFolderSummary } from '@/components/native-session-starter-card'
import { searchTranscriptEntries } from '@/components/session-search-logic'
import { buildSessionHeaderMenu } from '@/features/session/use-session-navigation'
import type { TranscriptListEntry } from '@/hooks/use-conversation-transcript'
import { shouldHoldStreamingKeepAwake } from '@/hooks/use-streaming-keep-awake'
import { applyMobileStreamEvent } from '@/sync/query-events'
import type { MobileWorkspace, SessionSummary } from '@/types/mobile'

describe('Round 4 mobile UX/UI & functional optimizations', () => {
  it('navigates in-session find matches with wrap-around and chronological ordering', () => {
    expect(stepFindMatchIndex(0, 0, 1)).toBe(0)
    expect(stepFindMatchIndex(0, 4, 1)).toBe(1)
    expect(stepFindMatchIndex(3, 4, 1)).toBe(0)
    expect(stepFindMatchIndex(0, 4, -1)).toBe(3)

    const invertedEntries: TranscriptListEntry[] = [
      {
        key: 'msg-new',
        gap: 12,
        closing: true,
        row: { kind: 'assistant', rowKey: '2', text: 'Updated gateway token refresh' },
      },
      {
        key: 'msg-old',
        gap: 12,
        closing: false,
        row: { kind: 'user', rowKey: '1', text: 'Check gateway token logic' },
      },
    ]
    const hits = searchTranscriptEntries(invertedEntries, 'gateway token')
    expect(hits.map((h) => h.entryKey)).toEqual(['msg-old', 'msg-new'])
    expect(hits[0]?.invertedIndex).toBe(1)
    expect(hits[1]?.invertedIndex).toBe(0)
  })

  it('includes Find in Session in header menu when onOpenFind is provided', () => {
    let openedFind = false
    const menu = buildSessionHeaderMenu({
      client: undefined,
      exportingLog: { current: false },
      headerCounts: { jobs: 0, subagents: 2 },
      onOpenCatalog: () => undefined,
      onOpenFind: () => {
        openedFind = true
      },
      onOpenOutline: () => undefined,
      onOpenWorkspaceFiles: () => undefined,
      sessionId: 's-1',
      sessionTitle: 'Demo',
    })
    expect(menu[0]?.value).toBe('find')
    menu[0]?.onSelect()
    expect(openedFind).toBe(true)
    expect(menu.some((row) => row.value === 'catalog')).toBe(true)
  })

  it('infers syntax languages from workspace paths and splits multiline tokens per line', () => {
    expect(inferCodeLanguageFromPath('src/features/session/session-screen.tsx')).toBe('typescript')
    expect(inferCodeLanguageFromPath('scripts/test-parity-gateway.mjs')).toBe('javascript')
    expect(inferCodeLanguageFromPath('ios/Podfile')).toBe('ruby')
    expect(inferCodeLanguageFromPath('Dockerfile')).toBe('bash')
    expect(inferCodeLanguageFromPath('unknown.customext')).toBeUndefined()

    const tokens = highlightCode('const x = 1\n/* line1\nline2 */\nreturn x', 'ts')
    const lines = splitHighlightedLines(tokens)
    expect(lines).toHaveLength(4)
    expect(lines[0]?.some((t) => t.kind === 'keyword' && t.text === 'const')).toBe(true)
    expect(lines[1]?.every((t) => t.kind === 'comment')).toBe(true)
    expect(lines[2]?.every((t) => t.kind === 'comment')).toBe(true)
    expect(lines[3]?.some((t) => t.kind === 'keyword' && t.text === 'return')).toBe(true)
  })

  it('parses inline workspace file paths with optional line suffixes and rejects non-file spans', () => {
    expect(parseWorkspaceInlineCodePath('src/api/mobile-api.ts')).toEqual({ path: 'src/api/mobile-api.ts' })
    expect(parseWorkspaceInlineCodePath('src/api/mobile-api.ts:142:8')).toEqual({
      path: 'src/api/mobile-api.ts',
      line: 142,
    })
    expect(parseWorkspaceInlineCodePath('./package.json#L19')).toEqual({ path: 'package.json', line: 19 })
    expect(parseWorkspaceInlineCodePath('.eslintrc.cjs')).toEqual({ path: '.eslintrc.cjs' })

    expect(parseWorkspaceInlineCodePath('https://example.com/a.ts')).toBeUndefined()
    expect(parseWorkspaceInlineCodePath('/v1/sessions/list')).toBeUndefined()
    expect(parseWorkspaceInlineCodePath('application/json')).toBeUndefined()
    expect(parseWorkspaceInlineCodePath('../secret.env')).toBeUndefined()
    expect(parseWorkspaceInlineCodePath('--max-old-space-size')).toBeUndefined()
    expect(parseWorkspaceInlineCodePath('useState')).toBeUndefined()
  })

  it('formats @path citations into composer drafts cleanly', () => {
    expect(appendWorkspaceReferenceToDraft('', 'src/index.ts')).toBe('@src/index.ts ')
    expect(appendWorkspaceReferenceToDraft('请检查', 'src/index.ts', 48)).toBe('请检查 @src/index.ts:48 ')
    expect(appendWorkspaceReferenceToDraft('', 'docs/my guide.md', 12)).toBe('@"docs/my guide.md":12 ')
  })

  it('builds drawer attention items with pending approvals prioritized before running sessions', () => {
    const sessions: SessionSummary[] = [
      {
        sessionId: 's-run',
        title: 'Running Refactor',
        updatedAt: 2000,
        running: true,
      },
      {
        sessionId: 's-approve',
        title: 'Deploy Approval',
        updatedAt: 1000,
        running: true,
        pendingInteractions: 2,
      },
      {
        sessionId: 's-archived',
        title: 'Old Session',
        updatedAt: 3000,
        pendingInteractions: 1,
      },
      {
        sessionId: 's-idle',
        title: 'Idle Session',
        updatedAt: 500,
      },
    ]
    const workspaces: MobileWorkspace[] = [
      { workspaceId: 'ws-1', path: '/Users/dev/deepseek-harness', title: 'DSH Core', sessionIds: ['s-approve'] },
    ]
    const items = buildDrawerAttentionItems({
      archivedSessionIds: new Set(['s-archived']),
      runningSubagents: new Map(),
      sessions,
      workspaces,
    })
    expect(items.map((i) => i.sessionId)).toEqual(['s-approve', 's-run'])
    expect(items[0]?.pendingInteractions).toBe(2)
    expect(items[0]?.workspaceLabel).toBe('DSH Core')
  })

  it('invalidates session list queries when SSE approval or question events arrive', () => {
    const client = new QueryClient()
    const listKey = queryKeys.sessionList('https://desktop.test', 'dev-1')
    client.setQueryData(listKey, { items: [] })
    applyMobileStreamEvent(client, {
      contractVersion: 1,
      eventId: 'ev-1',
      type: 'approval/requested',
      sessionId: 's-1',
      payload: {},
    })
    expect(client.getQueryState(listKey)?.isInvalidated).toBe(true)
    client.clear()
  })

  it('evaluates streaming keep-awake policy and high-risk approval commands accurately', () => {
    expect(shouldHoldStreamingKeepAwake({ preferenceEnabled: true, running: true })).toBe(true)
    expect(shouldHoldStreamingKeepAwake({ preferenceEnabled: true, running: false })).toBe(false)
    expect(shouldHoldStreamingKeepAwake({ preferenceEnabled: false, running: true })).toBe(false)

    expect(isHighRiskApprovalReason('bash', 'rm -rf /tmp/build-cache')).toBe(true)
    expect(isHighRiskApprovalReason('bash', 'git push --force origin main')).toBe(true)
    expect(isHighRiskApprovalReason('bash', 'pnpm run test')).toBe(false)
  })

  it('marks wide markdown tables as scrollable/expandable and summarizes starter workspace paths', () => {
    const md = '| A | B | C | D |\n| --- | --- | --- | --- |\n| 1 | 2 | 3 | 4 |'
    const blocks = parseBlocks(md)
    const tableBlock = blocks[0]
    expect(tableBlock?.kind).toBe('table')
    if (tableBlock) {
      expect(tableLayout(tableBlock).fills).toBe(false)
      expect(tableToTsv({ header: tableBlock.header ?? [], rows: tableBlock.rows ?? [] })).toBe(
        'A\tB\tC\tD\n1\t2\t3\t4',
      )
    }

    expect(formatWorkspaceFolderSummary('/Users/meiyu/code/deepseek/deepseek-harness-mobile/')).toEqual({
      name: 'deepseek-harness-mobile',
      path: '/Users/meiyu/code/deepseek/deepseek-harness-mobile',
    })
    expect(formatWorkspaceFolderSummary('   ')).toBeUndefined()
  })
})
