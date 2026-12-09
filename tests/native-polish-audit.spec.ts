import { createElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from './support/native-testing'

vi.mock('react-native', () => ({
  View: 'View',
  Text: 'Text',
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  Modal: 'Modal',
  ActivityIndicator: 'ActivityIndicator',
  StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
  Platform: { OS: 'ios', select: (options: Record<string, unknown>) => options.ios },
  AppState: { currentState: 'active', addEventListener: () => ({ remove: () => undefined }) },
}))
vi.mock('@/theme/hooks', async () => {
  const { themes } = await import('@/theme')
  return {
    useAppTheme: () => themes.light,
    useThemedStyles: (factory: (theme: unknown) => unknown) => factory(themes.light),
  }
})
vi.mock('@/components/native-icon', () => ({ NativeIcon: 'NativeIcon' }))
vi.mock('@/components/haptics', () => ({ tapFeedback: vi.fn() }))
vi.mock('@/components/native-action-button', () => ({ NativeActionButton: 'NativeActionButton' }))
vi.mock('@/components/native-anchored-panel', () => ({ NativeAnchoredPanel: 'NativeAnchoredPanel' }))
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }))
vi.mock('@/state/connection', () => ({ useConnectionStore: vi.fn(() => false) }))
vi.mock('@shopify/flash-list', () => ({ FlashList: 'FlashList' }))

import { deviceBoundSecureStoreOptions } from '@/api/secure-store-options'
import { NativeDiffFence } from '@/components/native-diff-fence'
import { buildJobLogCells } from '@/components/native-job-output-sheet'
import { isQueryTransportOnline } from '@/hooks/use-native-query-focus'

afterEach(async () => {
  await cleanup()
})

describe('third-pass native polish invariants', () => {
  it('binds SecureStore options to AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY when available', () => {
    const opts = deviceBoundSecureStoreOptions({ AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 7 })
    expect(opts).toEqual({ keychainAccessible: 7 })
    expect(deviceBoundSecureStoreOptions({})).toBeUndefined()
  })

  it('maps gateway MobileSyncStatus to TanStack Query online reachability', () => {
    expect(
      isQueryTransportOnline({
        hasConnection: false,
        hasEverConnected: true,
        manualSyncing: false,
        syncStatus: 'disconnected',
      }),
    ).toBe(true)
    expect(
      isQueryTransportOnline({
        hasConnection: true,
        hasEverConnected: false,
        manualSyncing: false,
        syncStatus: 'disconnected',
      }),
    ).toBe(true)
    expect(
      isQueryTransportOnline({
        hasConnection: true,
        hasEverConnected: true,
        manualSyncing: true,
        syncStatus: 'disconnected',
      }),
    ).toBe(true)
    expect(
      isQueryTransportOnline({
        hasConnection: true,
        hasEverConnected: true,
        manualSyncing: false,
        syncStatus: 'connecting',
      }),
    ).toBe(true)
    expect(
      isQueryTransportOnline({
        hasConnection: true,
        hasEverConnected: true,
        manualSyncing: false,
        syncStatus: 'connected',
      }),
    ).toBe(true)
    expect(
      isQueryTransportOnline({
        hasConnection: true,
        hasEverConnected: true,
        manualSyncing: false,
        syncStatus: 'disconnected',
      }),
    ).toBe(false)
  })

  it('chunks terminal job logs into 40-line cells for FlashList recycling', () => {
    expect(buildJobLogCells('')).toEqual([])
    const sample = Array.from({ length: 95 }, (_, idx) => `line-${idx + 1}`).join('\n')
    const cells = buildJobLogCells(sample)
    expect(cells).toHaveLength(3)
    expect(cells[0]?.id).toBe('log-0')
    expect(cells[1]?.id).toBe('log-40')
    expect(cells[2]?.id).toBe('log-80')
    expect(cells[2]?.text.split('\n')).toHaveLength(15)
  })

  it('folds large diff fences at 80 rows initially and expands on press', async () => {
    const largeDiff = Array.from({ length: 130 }, (_, idx) => `+added line ${idx + 1}`).join('\n')
    const renderer = await render(
      createElement(NativeDiffFence, {
        copied: false,
        failed: false,
        onCopy: () => undefined,
        spacing: 0,
        text: largeDiff,
      }),
    )
    const renderedTexts = (): string[] =>
      renderer.container.queryAll((node) => node.type === 'Text').map((node) => String(node.props.children))

    expect(renderedTexts()).toContain('+added line 80')
    expect(renderedTexts()).not.toContain('+added line 81')
    expect(renderedTexts()).toContain('展开全部 130 行')

    const expandBtn = renderer.container.queryAll((node) => node.props.accessibilityLabel === '展开全部 130 行')[0]!
    await act(async () => {
      fireEvent.press(expandBtn)
    })
    expect(renderedTexts()).toContain('+added line 130')
    expect(renderedTexts()).toContain('收起')
  })
})
