import { createElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, type RenderResult } from './support/native-testing'
import { resolveSessionLoadingMode, type SessionLoadingInput } from '@/components/session-loading-logic'

vi.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator',
  Pressable: 'Pressable',
  StyleSheet: { create: <T>(s: T): T => s, hairlineWidth: 0.5 },
  Text: 'Text',
  View: 'View',
}))
vi.mock('@/theme/hooks', async () => {
  const { themes } = await import('@/theme')
  return {
    useAppTheme: () => themes.light,
    useThemedStyles: (factory: (theme: unknown) => unknown) => factory(themes.light),
  }
})
vi.mock('@/components/skeleton', () => ({ SkeletonConversation: 'SkeletonConversation' }))
vi.mock('@/components/native-icon', () => ({ NativeIcon: 'Icon' }))
vi.mock('@/components/native-running-ring', () => ({ NativeRunningRing: 'RunningRing' }))
vi.mock('@/components/native-swipeable-row', async () => {
  const { createElement: h } = await import('react')
  return { NativeSwipeableRow: (props: { children: unknown }) => h('SwipeRow', null, props.children as never) }
})
vi.mock('@/components/native-anchored-panel', () => ({ NativeAnchoredPanel: () => null }))
vi.mock('@/components/native-menu-panel', () => ({ NativeMenuPanel: () => null }))

import { SessionLoadingStage, SessionSyncingPill } from '@/components/native-session-loading'
import { SessionItem } from '@/components/session-drawer-items'

afterEach(cleanup)

function collectTexts(renderer: RenderResult): string[] {
  return renderer.container
    .queryAll((node) => node.type === 'Text')
    .flatMap((node) => node.children.filter((child): child is string => typeof child === 'string'))
}

const baseInput: SessionLoadingInput = {
  bootstrapPending: false,
  entryCount: 0,
  eventsFetching: false,
  historyError: false,
  historyFetching: false,
  historyPending: false,
  manualRefreshing: false,
  running: false,
  switchTransitioning: false,
}

describe('session switching and loading UX', () => {
  it('shows upright skeleton mode when switching to an uncached conversation (bootstrap or history pending)', () => {
    expect(resolveSessionLoadingMode({ ...baseInput, bootstrapPending: true })).toBe('skeleton')
    expect(resolveSessionLoadingMode({ ...baseInput, historyPending: true })).toBe('skeleton')
    expect(resolveSessionLoadingMode({ ...baseInput, historyFetching: true })).toBe('skeleton')
  })

  it('avoids skeleton mode when history errored or when pull-to-refresh is active', () => {
    expect(resolveSessionLoadingMode({ ...baseInput, historyPending: true, historyError: true })).not.toBe('skeleton')
    expect(
      resolveSessionLoadingMode({ ...baseInput, entryCount: 4, historyFetching: true, manualRefreshing: true }),
    ).toBe('ready')
  })

  it('shows non-blocking syncing pill when switching between cached conversations or refreshing in background', () => {
    expect(resolveSessionLoadingMode({ ...baseInput, entryCount: 6, switchTransitioning: true })).toBe('syncing')
    expect(resolveSessionLoadingMode({ ...baseInput, entryCount: 6, historyFetching: true })).toBe('syncing')
    expect(resolveSessionLoadingMode({ ...baseInput, entryCount: 6, eventsFetching: true })).toBe('syncing')
    expect(resolveSessionLoadingMode({ ...baseInput, entryCount: 6 })).toBe('ready')
  })

  it('shows starter mode only once a non-running blank session finishes loading empty', () => {
    expect(resolveSessionLoadingMode(baseInput)).toBe('starter')
    expect(resolveSessionLoadingMode({ ...baseInput, running: true })).toBe('ready')
  })

  it('renders upright SessionLoadingStage and SessionSyncingPill with activity indicators and localized copy', async () => {
    const loading = await render(createElement(SessionLoadingStage))
    expect(collectTexts(loading)).toContain('正在加载对话内容…')
    expect(loading.container.queryAll((node) => node.type === 'ActivityIndicator').length).toBe(1)
    expect(loading.container.queryAll((node) => node.type === 'SkeletonConversation').length).toBe(1)

    const syncing = await render(createElement(SessionSyncingPill))
    expect(collectTexts(syncing)).toContain('正在同步最新对话…')
    expect(syncing.container.queryAll((node) => node.type === 'ActivityIndicator').length).toBe(1)
  })

  it('renders an immediate switching spinner and busy accessibility state on tapped drawer SessionItem', async () => {
    const noop = () => undefined
    const renderer = await render(
      createElement(SessionItem, {
        archived: false,
        onArchive: noop,
        onCopyId: noop,
        onExport: noop,
        onFork: noop,
        onMoveDown: undefined,
        onMoveUp: undefined,
        onPress: noop,
        onRename: noop,
        onRestore: noop,
        onTogglePin: noop,
        onToggleUnread: noop,
        pinned: false,
        selected: true,
        session: { sessionId: 'sess-next', title: 'Target conversation', updatedAt: 1_700_000_000_000 },
        subagentsRunning: 0,
        switching: true,
      }),
    )
    expect(renderer.container.queryAll((node) => node.type === 'ActivityIndicator').length).toBe(1)
    const rowBtn = renderer.container.queryAll((node) => node.props.accessibilityRole === 'button')[0]!
    expect(rowBtn.props.accessibilityState).toEqual({ busy: true, selected: true })
  })
})
