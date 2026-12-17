import { MobileApi } from '@/api/mobile-api'
import { diffFenceToToolFileChange } from '@/components/markdown-diff-fence'
import { filterTableRows, formatTableCitation, tableToMarkdown } from '@/components/markdown-table-logic'
import { formatIncompleteTodosCitation, todoCompletionRatio, type TodoItem } from '@/components/todo-logic'
import { computeDiffHunkStartIndices, filterNumberedDiffLines, numberDiffLines } from '@/components/tool-diff-logic'
import { buildSessionLogMarkdown, copySessionLogMarkdown } from '@/export/session-log-share'
import { parseConnectClipboard, parsePairingQrPayload } from '@/features/connection/connect-clipboard-logic'
import { resolveRecentModels, useRecentModelsStore } from '@/state/recent-models'
import type { MobileModelProviderGroup } from '@/types/mobile'
import { describe, expect, it, vi } from 'vitest'

const clipboardSetSpy = vi.hoisted(() => vi.fn(async () => undefined))
vi.mock('expo-clipboard', () => ({
  setStringAsync: clipboardSetSpy,
}))
vi.mock('expo-file-system', () => ({
  File: class {},
  Paths: { cache: '/tmp' },
}))
vi.mock('expo-sharing', () => ({
  isAvailableAsync: async () => false,
  shareAsync: async () => undefined,
}))

describe('Round 7 pure logic and API helpers', () => {
  it('POSTs to /v1/sessions/:sessionId/jobs/:jobId/kill via MobileApi.killJob', async () => {
    const fetchSpy = vi.fn(
      async () =>
        new Response(JSON.stringify({ contractVersion: 1, data: { killed: true } }), {
          headers: { 'content-type': 'application/json' },
          status: 200,
        }),
    )
    const originalFetch = globalThis.fetch
    globalThis.fetch = fetchSpy as typeof fetch
    try {
      const api = new MobileApi({
        deviceId: 'dev_1',
        accessToken: 'tok_1',
        gatewayUrl: 'https://desktop.example.com',
      })
      await api.killJob('ses/alpha', 'job:42')
      expect(fetchSpy).toHaveBeenCalledTimes(1)
      const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit]
      expect(url).toBe('https://desktop.example.com/v1/sessions/ses%2Falpha/jobs/job%3A42/kill')
      expect(init.method).toBe('POST')
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  it('exports GFM Markdown tables, filters rows case-insensitively, and caps table citations', () => {
    const table = {
      header: ['Package', 'Latency', 'Notes'],
      rows: [
        ['dsh-core', '12ms', 'Pipe | escaped'],
        ['dsh-mobile', '4ms', 'Native Hermes'],
      ],
    }
    const md = tableToMarkdown(table)
    expect(md).toContain('| Package | Latency | Notes |')
    expect(md).toContain('| --- | --- | --- |')
    expect(md).toContain('Pipe \\| escaped')

    expect(filterTableRows(table.rows, 'hermes')).toEqual([['dsh-mobile', '4ms', 'Native Hermes']])
    expect(filterTableRows(table.rows, '  ')).toEqual(table.rows)

    const cited = formatTableCitation(
      {
        header: ['Row'],
        rows: [['one'], ['two'], ['three']],
      },
      2,
    )
    expect(cited).toContain('| one |')
    expect(cited).toContain('| two |')
    expect(cited).toContain('已省略其余 1 行')
  })

  it('computes diff hunk start indices, filters numbered diff lines, and converts diff fences to ToolFileChange', () => {
    const numbered = numberDiffLines([
      { kind: 'context', text: 'line 1' },
      { kind: 'removed', text: 'old A' },
      { kind: 'added', text: 'new A' },
      { kind: 'context', text: 'line 3' },
      { kind: 'added', text: 'new B' },
    ])
    expect(computeDiffHunkStartIndices(numbered)).toEqual([1, 4])
    expect(filterNumberedDiffLines(numbered, 'new').map((row) => row.text)).toEqual(['new A', 'new B'])

    const fence = [
      '--- a/src/app.ts',
      '+++ b/src/app.ts',
      '@@ -1,2 +1,2 @@',
      '-const oldVal = 1',
      '+const newVal = 2',
      ' export { newVal }',
    ].join('\n')
    const change = diffFenceToToolFileChange(fence)
    expect(change.path).toBe('src/app.ts')
    expect(change.added).toBe(1)
    expect(change.removed).toBe(1)
    expect(change.lines.some((line) => line.kind === 'added' && line.text === 'const newVal = 2')).toBe(true)
  })

  it('records deduplicated recent model routes and resolves live quick-switch chips excluding current selection', () => {
    useRecentModelsStore.getState().clearRecentModels()
    const groups: MobileModelProviderGroup[] = [
      {
        id: 'deepseek',
        name: 'DeepSeek',
        models: [
          { id: 'deepseek-chat', name: 'DeepSeek Chat' },
          { id: 'deepseek-reasoner', name: 'DeepSeek Reasoner' },
        ],
      },
      {
        id: 'gemini',
        name: 'Gemini',
        models: [{ id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro' }],
      },
    ]
    useRecentModelsStore.getState().recordRecentModel({ provider: 'deepseek', model: 'deepseek-chat' })
    useRecentModelsStore.getState().recordRecentModel({ provider: 'gemini', model: 'gemini-2.5-pro' })
    useRecentModelsStore.getState().recordRecentModel({ provider: 'stale', model: 'removed' })
    useRecentModelsStore.getState().recordRecentModel({ provider: 'deepseek', model: 'deepseek-reasoner' })

    const chips = resolveRecentModels(groups, useRecentModelsStore.getState().recent, {
      provider: 'deepseek',
      model: 'deepseek-reasoner',
    })
    expect(chips.map((c) => c.choice)).toEqual([
      { provider: 'gemini', model: 'gemini-2.5-pro' },
      { provider: 'deepseek', model: 'deepseek-chat' },
    ])
  })

  it('computes todo completion ratio and formats incomplete todos checklist citation', () => {
    const todos: TodoItem[] = [
      { content: 'Audit schema', status: 'completed' },
      { content: 'Wire mobile endpoint', status: 'in_progress' },
      { content: 'Run release build', status: 'pending' },
    ]
    expect(todoCompletionRatio(todos)).toBeCloseTo(1 / 3)
    const citation = formatIncompleteTodosCitation(todos)
    expect(citation).toContain('待继续完成的任务：')
    expect(citation).toContain('- [ ] (进行中) Wire mobile endpoint')
    expect(citation).toContain('- [ ] Run release build')
    expect(citation).not.toContain('Audit schema')
    expect(formatIncompleteTodosCitation([{ content: 'Done', status: 'completed' }])).toBe('')
  })

  it('builds and copies full session Markdown transcript via copySessionLogMarkdown', async () => {
    clipboardSetSpy.mockClear()
    const fakeClient = {
      sessionHistory: vi.fn(async () => ({
        hasMore: false,
        items: [
          {
            seq: 1,
            timestamp: 1_700_000_000_000,
            event: { type: 'user/message', data: { content: [{ type: 'text', text: 'Summarize changes' }] } },
          },
        ],
      })),
    } as unknown as MobileApi

    const md = await buildSessionLogMarkdown(
      fakeClient,
      { sessionId: 'ses_md', title: 'Release Review' },
      new Date('2026-12-11T08:00:00Z'),
    )
    expect(md).toContain('# Release Review')

    const outcome = await copySessionLogMarkdown(
      fakeClient,
      { sessionId: 'ses_md', title: 'Release Review' },
      new Date('2026-12-11T08:00:00Z'),
    )
    expect(outcome).toBe('copied')
    expect(clipboardSetSpy).toHaveBeenCalledTimes(1)
  })

  it('recognizes pairing QR JSON, gateway URLs, and labeled passwords from clipboard text', () => {
    const qrJson = JSON.stringify({
      version: 1,
      gatewayUrl: 'https://tunnel.trycloudflare.com/',
      pairingId: 'pair_123',
      pairingSecret: 'sec_abc',
      expiresAt: '2026-12-11T12:00:00Z',
    })
    const parsedQr = parseConnectClipboard(qrJson)
    expect(parsedQr.kind).toBe('pairing')
    expect(parsePairingQrPayload(qrJson).gatewayUrl).toBe('https://tunnel.trycloudflare.com')

    expect(parseConnectClipboard('桌面端地址 https://demo.trycloudflare.com/ 密码：dsh-9981')).toEqual({
      gatewayUrl: 'https://demo.trycloudflare.com',
      kind: 'url',
      password: 'dsh-9981',
    })
    expect(parseConnectClipboard('https://only-host.trycloudflare.com')).toEqual({
      gatewayUrl: 'https://only-host.trycloudflare.com',
      kind: 'url',
    })
    expect(parseConnectClipboard('not a url at all')).toEqual({ kind: 'empty' })
  })
})
