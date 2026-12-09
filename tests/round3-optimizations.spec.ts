import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { queryKeys } from '@/api/query-keys'
import { parseBlocks } from '@/components/markdown-blocks'
import { parseBlocksIncremental } from '@/components/markdown-stream-cache'
import { buildBreadcrumbSegments } from '@/components/workspace-files-logic'
import { clampZoomScale, horizontalSwipeDecision, pinchDistance } from '@/components/pinch-zoom-logic'
import {
  allCatalogSubagentRoutes,
  readAllowedSubagentModels,
  toggleAllowedSubagentModel,
} from '@/components/settings/subagent-allowed-models'
import { actionableToolFilePath, extractWebSearchSources } from '@/components/tool-specialized-view'
import { userReferenceTargets } from '@/components/user-references'
import { profileIdOf, upsertProfileList } from '@/state/connection-profiles'
import { useOfflineOutboxStore } from '@/state/offline-outbox'
import { hydrateCachedSessionTranscript, persistCachedSessionTranscript } from '@/state/session-transcript-cache'
import type { SessionListStorage } from '@/state/session-list-cache'

function createMemoryStorage(): SessionListStorage {
  const map = new Map<string, string>()
  return {
    getItem: async (k) => map.get(k) ?? null,
    setItem: async (k, v) => {
      map.set(k, v)
    },
    removeItem: async (k) => {
      map.delete(k)
    },
  }
}

describe('Round 3 mobile optimizations', () => {
  it('resolves navigable targets for both @session and @file references', () => {
    const refs = userReferenceTargets('参考 @[架构评审](dsh-session:sess_42) 修改 @src/index.ts 和 @"docs/my guide.md"')
    expect(refs).toEqual([
      { kind: 'session', label: '架构评审', target: 'sess_42' },
      { kind: 'file', label: 'src/index.ts', target: 'src/index.ts' },
      { kind: 'file', label: 'docs/my guide.md', target: 'docs/my guide.md' },
    ])
  })

  it('builds workspace breadcrumb segments cleanly', () => {
    expect(buildBreadcrumbSegments('packages/client/src/')).toEqual([
      { label: '根目录', prefix: '' },
      { label: 'packages', prefix: 'packages/' },
      { label: 'client', prefix: 'packages/client/' },
      { label: 'src', prefix: 'packages/client/src/' },
    ])
  })

  it('hydrates and LRU-evicts cached session transcripts on disk', async () => {
    const storage = createMemoryStorage()
    const conn = { gatewayUrl: 'https://host.example.com', deviceId: 'dev1', accessToken: 'tok1' }
    await persistCachedSessionTranscript(
      conn,
      's-1',
      {
        hasMore: false,
        items: [{ seq: 1, event: { type: 'user', content: 'hello' } }],
      },
      storage,
    )
    const qc = new QueryClient()
    const hydrated = await hydrateCachedSessionTranscript(qc, conn, 's-1', storage)
    expect(hydrated).toBe(true)
    expect(qc.getQueryData<{ items: unknown[] }>(queryKeys.sessionEvents('s-1'))?.items).toHaveLength(1)
  })

  it('queues prompts into offline outbox and flushes in FIFO order on reconnect', async () => {
    const storage = createMemoryStorage()
    useOfflineOutboxStore.setState({ hydrated: true, flushing: false, items: [] })
    await useOfflineOutboxStore.getState().enqueue('sess-a', [{ type: 'text', text: 'first' }], storage)
    await useOfflineOutboxStore.getState().enqueue('sess-a', [{ type: 'text', text: 'second' }], storage)
    const sent: string[] = []
    const count = await useOfflineOutboxStore.getState().flushSession(
      'sess-a',
      async (content) => {
        if (content[0]?.type === 'text') sent.push(content[0].text)
      },
      storage,
    )
    expect(count).toBe(2)
    expect(sent).toEqual(['first', 'second'])
    expect(useOfflineOutboxStore.getState().items).toHaveLength(0)
  })

  it('manages multi-host desktop profiles and auto-rebinds rotated ephemeral tunnel URLs', () => {
    const oldTunnel = { gatewayUrl: 'https://abc-old.trycloudflare.com', deviceId: 'dev_old', accessToken: 't1' }
    const officeLan = { gatewayUrl: 'http://192.168.1.20:8787', deviceId: 'dev_lan', accessToken: 't2' }
    const rotatedTunnel = { gatewayUrl: 'https://xyz-new.trycloudflare.com', deviceId: 'dev_new', accessToken: 't3' }
    let list = upsertProfileList([], oldTunnel, { now: 100 })
    list = upsertProfileList(list, officeLan, { now: 200 })
    expect(list).toHaveLength(2)
    // Re-pairing while oldTunnel was active replaces the dead ephemeral tunnel entry instead of piling up stale URLs
    list = upsertProfileList(list, rotatedTunnel, { replaceActiveTunnelId: profileIdOf(oldTunnel), now: 300 })
    expect(list.map((p) => p.connection.gatewayUrl)).toEqual([
      'https://xyz-new.trycloudflare.com',
      'http://192.168.1.20:8787',
    ])
  })

  it('reads, toggles, and bulk-selects Subagent allowedModels routes matching desktop schema', () => {
    const initial = readAllowedSubagentModels({
      enabled: true,
      allowedModels: [{ provider: 'deepseek', model: 'deepseek-chat' }, { malformed: true }],
    })
    expect(initial).toEqual([{ provider: 'deepseek', model: 'deepseek-chat' }])
    const added = toggleAllowedSubagentModel(initial, { provider: 'openai', model: 'gpt-5' })
    expect(added).toHaveLength(2)
    const removed = toggleAllowedSubagentModel(added, { provider: 'deepseek', model: 'deepseek-chat' })
    expect(removed).toEqual([{ provider: 'openai', model: 'gpt-5' }])
    const all = allCatalogSubagentRoutes([
      { id: 'deepseek', name: 'DeepSeek', models: [{ id: 'deepseek-chat', name: 'Chat' }] },
    ])
    expect(all).toEqual([{ provider: 'deepseek', model: 'deepseek-chat' }])
  })

  it('incrementally parses growing streamed Markdown identically to full parseBlocks', () => {
    const p1 = '# Title\n\n' + 'First settled paragraph with enough length. '.repeat(12) + '\n\n'
    const p2 = '```ts\nconst x = 1\nconst y = 2\n```\n\n'
    const tail1 = 'Streaming tail token 1'
    const tail2 = 'Streaming tail token 1 and token 2 with `code`'
    const step1 = parseBlocksIncremental(p1 + tail1, undefined)
    expect(step1.snapshot.settledPrefix.length).toBeGreaterThan(0)
    expect(step1.blocks).toEqual(parseBlocks(p1 + tail1))
    const step2 = parseBlocksIncremental(p1 + p2 + tail2, step1.snapshot)
    expect(step2.blocks).toEqual(parseBlocks(p1 + p2 + tail2))
  })

  it('computes pinch zoom clamping, touch distance, and horizontal swipe thresholds', () => {
    expect(pinchDistance({ pageX: 0, pageY: 0 }, { pageX: 30, pageY: 40 })).toBe(50)
    expect(clampZoomScale(6.2)).toBe(4)
    expect(clampZoomScale(0.4)).toBe(1)
    expect(horizontalSwipeDecision(-80, 10)).toBe('left')
    expect(horizontalSwipeDecision(75, 12)).toBe('right')
    expect(horizontalSwipeDecision(-40, 38)).toBeNull()
  })

  it('extracts actionable tool file paths and deduplicated web search sources', () => {
    expect(actionableToolFilePath({ kind: 'read', path: 'src/app.ts' })).toBe('src/app.ts')
    expect(actionableToolFilePath({ kind: 'command', command: 'ls' })).toBeUndefined()
    const sources = extractWebSearchSources(
      '1. [Expo Docs](https://docs.expo.dev/router/introduction/)\n2. [React Native](https://reactnative.dev/docs/getting-started)\nDuplicate https://reactnative.dev/docs/getting-started',
    )
    expect(sources).toEqual([
      { title: 'Expo Docs', url: 'https://docs.expo.dev/router/introduction/', domain: 'docs.expo.dev' },
      { title: 'React Native', url: 'https://reactnative.dev/docs/getting-started', domain: 'reactnative.dev' },
    ])
  })
})
