import { describe, expect, it } from 'vitest'
import { findDeliverableMatchingLines, parseDeliverableSearchQuery } from '@/components/deliverable-preview-logic'
import { formatToolFailureCitation, formatTurnFailureCitation } from '@/components/failure-citation-logic'
import { filterJobLogText, formatJobLogTailCitation, stripAnsiSequences } from '@/components/job-output-logic'
import {
  buildFileChangesOutline,
  buildIssuesOutline,
  extractTouchedSessionPaths,
} from '@/components/session-search-logic'
import { buildWorkspaceHomeOverview } from '@/features/workspace/workspace-home-logic'
import type { TranscriptListEntry } from '@/hooks/use-conversation-transcript'
import { useRecentWorkspaceFilesStore } from '@/state/recent-workspace-files'

describe('Round 6 pure logic helpers', () => {
  it('parses deliverable jump-to-line queries (:128, #128, L128) and finds substring line matches', () => {
    expect(parseDeliverableSearchQuery('')).toEqual({ kind: 'empty' })
    expect(parseDeliverableSearchQuery(':128')).toEqual({ kind: 'line', line: 128 })
    expect(parseDeliverableSearchQuery('#42')).toEqual({ kind: 'line', line: 42 })
    expect(parseDeliverableSearchQuery('L9')).toEqual({ kind: 'line', line: 9 })
    expect(parseDeliverableSearchQuery('useQuery')).toEqual({ kind: 'text', query: 'useQuery' })

    const sampleText = [
      'import React from "react"',
      'const x = useQuery()',
      'export function App() {',
      '  useQuery()',
      '}',
    ].join('\n')
    expect(findDeliverableMatchingLines(sampleText, 'usequery')).toEqual([2, 4])
    expect(findDeliverableMatchingLines(sampleText, '')).toEqual([])
  })

  it('records deduplicated recent workspace files per session capped at 12', () => {
    useRecentWorkspaceFilesStore.setState({ bySession: {} })
    for (let i = 1; i <= 15; i += 1) {
      useRecentWorkspaceFilesStore.getState().recordRecentFile('sess-1', `./src/file-${String(i)}.ts`)
    }
    useRecentWorkspaceFilesStore.getState().recordRecentFile('sess-1', 'src/file-10.ts')
    const list = useRecentWorkspaceFilesStore.getState().bySession['sess-1'] ?? []
    expect(list.length).toBe(12)
    expect(list[0]).toBe('src/file-10.ts')
    expect(list[1]).toBe('src/file-15.ts')
  })

  it('strips ANSI CSI/OSC sequences, filters job log lines, and formats trailing log citations', () => {
    const raw = '\u001B[32mPASS\u001B[0m tests/app.spec.ts\r\nprogress 20%\r\u001B[31mFAIL\u001B[0m tests/api.spec.ts'
    const clean = stripAnsiSequences(raw)
    expect(clean).toBe('PASS tests/app.spec.ts\nFAIL tests/api.spec.ts')
    expect(filterJobLogText(clean, 'fail')).toBe('FAIL tests/api.spec.ts')
    const citation = formatJobLogTailCitation('pnpm test', clean, 1)
    expect(citation).toContain('> pnpm test')
    expect(citation).toContain('FAIL tests/api.spec.ts')
    expect(citation).not.toContain('PASS tests/app.spec.ts')
  })

  it('formats failed tool outputs and turn-level failures as clean Markdown draft citations', () => {
    const toolCite = formatToolFailureCitation({
      exitLabel: '退出码 1',
      output: '\u001B[31mError: ENOENT\u001B[0m\n  at openFile (fs.js:12)',
      title: 'pnpm build',
    })
    expect(toolCite).toContain('> pnpm build · 退出码 1')
    expect(toolCite).toContain('Error: ENOENT')

    const turnCite = formatTurnFailureCitation('Rate limit exceeded\nRetry after 5s', 'ERR_RATE_LIMIT')
    expect(turnCite).toBe('> [ERR_RATE_LIMIT] Rate limit exceeded\n> Retry after 5s')
  })

  it('builds changed-file outline, issue outline, and session touched paths from inverted transcript entries', () => {
    const entries: TranscriptListEntry[] = [
      {
        closing: false,
        gap: 12,
        key: 'deliv-1',
        row: {
          kind: 'deliverables',
          rowKey: 'deliv-1',
          files: [{ path: 'docs/guide.md', description: 'Updated architecture guide' }],
        },
      },
      {
        closing: false,
        gap: 16,
        key: 'turn-2',
        row: {
          failed: true,
          kind: 'turn',
          locked: true,
          rowKey: 'turn-2',
          title: 'Turn 2',
          rows: [
            {
              activities: ['edit', 'commands'],
              activity: 'edit',
              kind: 'process',
              rowKey: 'proc-2',
              running: false,
              title: 'Edited files',
              rows: [
                {
                  kind: 'tool',
                  callId: 't-edit',
                  toolName: 'edit',
                  toolInput: JSON.stringify({ file_path: 'src/app.tsx', old_string: 'a', new_string: 'b\nc' }),
                  state: 'completed',
                },
                {
                  kind: 'tool',
                  callId: 't-fail',
                  toolName: 'bash',
                  summary: 'pnpm typecheck',
                  output: 'TS2322: Type string is not assignable to number',
                  state: 'failed',
                },
              ],
            },
          ],
        },
      },
      {
        closing: false,
        gap: 12,
        key: 'err-1',
        row: { kind: 'turn-error', rowKey: 'te-1', message: 'Upstream gateway timeout', code: 'E_TIMEOUT' },
      },
    ]
    const files = buildFileChangesOutline(entries)
    expect(files.map((f) => f.filePath)).toEqual(['src/app.tsx', 'docs/guide.md'])
    expect(files[0]?.subtitle).toBe('+2 / -1')

    const issues = buildIssuesOutline(entries)
    expect(issues.length).toBe(2)
    expect(issues[0]?.preview).toContain('Upstream gateway timeout')
    expect(issues[1]?.subtitle).toBe('bash')

    const touched = extractTouchedSessionPaths(entries)
    expect(touched).toEqual(['docs/guide.md', 'src/app.tsx'])
  })

  it('partitions Workspace home overview into pending/running attention cards and top recent non-blank sessions', () => {
    const overview = buildWorkspaceHomeOverview(
      {
        items: [
          { sessionId: 's-old', title: 'Old', updatedAt: 10 },
          { sessionId: 's-run', title: 'Running build', running: true, updatedAt: 20 },
          { sessionId: 's-pend', title: 'Needs approval', pendingInteractions: 2, updatedAt: 15 },
          { sessionId: 's-blank', title: 'Blank', blank: true, updatedAt: 99 },
          { sessionId: 's-arch', title: 'Archived', updatedAt: 120 },
          { sessionId: 's-rec1', title: 'Recent 1', updatedAt: 50 },
          { sessionId: 's-rec2', title: 'Recent 2', updatedAt: 40 },
        ],
        workspaces: [],
        archivedSessionIds: ['s-arch'],
        pinnedSessionIds: [],
      },
      2,
    )
    expect(overview.attentionSessions.map((s) => s.sessionId)).toEqual(['s-pend', 's-run'])
    expect(overview.recentSessions.map((s) => s.sessionId)).toEqual(['s-rec1', 's-rec2'])
  })
})
