import { createElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from './support/native-testing'
import { darkTheme, mobileTheme } from '@/theme'
import { makeNativeMarkdownStyles } from '@/components/native-markdown-styles'

const { routerState } = vi.hoisted(() => ({
  routerState: { pathname: '/workspace', params: {} as Record<string, string> },
}))

vi.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator',
  Keyboard: { dismiss: vi.fn() },
  Platform: { OS: 'ios', select: (options: Record<string, unknown>) => options.ios },
  Pressable: 'Pressable',
  StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
  Text: 'Text',
  TextInput: 'TextInput',
  View: 'View',
}))
vi.mock('expo-router', () => ({
  router: { push: vi.fn(), replace: vi.fn() },
  usePathname: () => routerState.pathname,
  useGlobalSearchParams: () => routerState.params,
}))
vi.mock('react-native-svg', () => ({
  default: 'Svg',
  SvgXml: 'SvgXml',
}))
vi.mock('@/theme/hooks', () => ({
  useAppTheme: () => mobileTheme,
  useThemedStyles: (factory: (theme: unknown) => unknown) => factory(mobileTheme),
}))
vi.mock('@/components/native-brand-mark', () => ({ NativeBrandMark: 'BrandMark' }))
vi.mock('@/components/native-icon', () => ({ NativeIcon: 'NativeIcon' }))
vi.mock('@/components/native-running-ring', () => ({ NativeRunningRing: 'RunningRing' }))
vi.mock('@/components/native-swipeable-row', async () => {
  const { createElement: h } = await import('react')
  return { NativeSwipeableRow: (props: { children: unknown }) => h('SwipeRow', null, props.children as never) }
})
vi.mock('@/components/native-anchored-panel', () => ({ NativeAnchoredPanel: () => null }))
vi.mock('@/components/native-menu-panel', () => ({ NativeMenuPanel: () => null }))

import { SessionEmptyHero } from '@/components/session-empty-hero'
import { SessionDrawerHeader } from '@/components/session-drawer-header'
import { SessionItem, WorkspaceItem } from '@/components/session-drawer-items'

afterEach(() => {
  cleanup()
  routerState.pathname = '/workspace'
  routerState.params = {}
})

describe('P1 visual and parity regressions', () => {
  it('aligns dark layer-1 surface token to rgb(35, 35, 36)', () => {
    expect(darkTheme.colors.surface).toBe('rgb(35, 35, 36)')
  })

  it('matches desktop markdown heading weights (700) and h4 body size (14)', () => {
    const styles = makeNativeMarkdownStyles(mobileTheme)
    expect(styles.heading.fontWeight).toBe('700')
    expect(styles.h4.fontSize).toBe(14)
    expect(styles.h4.fontWeight).toBe('600')
    expect(styles.h4.lineHeight).toBe(24)
    expect(styles.quoteText.color).toBe(mobileTheme.colors.ink)
    expect((styles.quoteText as { fontStyle?: string }).fontStyle).toBeUndefined()
  })

  it('aligns dark accentSoftText, light overlay, and warning tokens with desktop CSS', () => {
    expect(darkTheme.colors.accentSoftText).toBe('rgb(249, 250, 251)')
    expect(mobileTheme.colors.overlay).toBe('rgba(0, 0, 0, 0.24)')
    expect(mobileTheme.colors.warning).toBe('rgb(245, 158, 11)')
    expect(darkTheme.colors.warning).toBe('rgb(245, 158, 11)')
  })

  it('renders SessionEmptyHero with 34px brand mark, title, and preview badge', async () => {
    const tree = await render(createElement(SessionEmptyHero))
    const mark = tree.container.queryAll((node) => node.type === 'BrandMark')[0]
    expect(mark?.props.size).toBe(34)
    const texts = tree.container
      .queryAll((node) => node.type === 'Text')
      .map((node) => [].concat(node.props.children as never).join(''))
    expect(texts).toContain('探索未至之境')
    expect(texts).toContain('预览版')
  })

  it('renders active nav chip state and Desktop SVG wordmark in SessionDrawerHeader', async () => {
    routerState.pathname = '/settings'
    routerState.params = { section: 'plugins' }
    const tree = await render(
      createElement(SessionDrawerHeader, {
        activeProfile: undefined,
        allowFullAccess: false,
        connection: null,
        groupBy: 'workspace',
        hostPickerOpen: false,
        isFetching: false,
        manualSyncing: false,
        onClearSearch: vi.fn(),
        onCloseDrawer: vi.fn(),
        onCreateSession: vi.fn(),
        onManualSync: vi.fn(),
        onOpenAddWorkspace: vi.fn(),
        onOpenHostPicker: vi.fn(),
        onOpenSearch: vi.fn(),
        onOpenSettings: vi.fn(),
        onSearchChange: vi.fn(),
        onToggleOptions: vi.fn(),
        optionsOpen: false,
        profileCount: 1,
        search: '',
        searchOpen: false,
      }),
    )
    expect(tree.container.queryAll((node) => node.type === 'SvgXml').length).toBe(1)
    const pluginsButton = tree.container.queryAll(
      (node) => node.type === 'Pressable' && node.props.accessibilityLabel === '插件',
    )[0]
    const automationsButton = tree.container.queryAll(
      (node) => node.type === 'Pressable' && node.props.accessibilityLabel === '自动化任务',
    )[0]
    expect(pluginsButton?.props.accessibilityState).toEqual({ selected: true })
    expect(automationsButton?.props.accessibilityState).toEqual({ selected: false })
  })

  it('renders pin-fill glyph for pinned SessionItem and quick-create button on WorkspaceItem', async () => {
    const noop = () => undefined
    const pinnedTree = await render(
      createElement(SessionItem, {
        onArchive: noop,
        onCopyId: noop,
        onExport: noop,
        onFork: noop,
        onPress: noop,
        onRename: noop,
        onRestore: noop,
        onTogglePin: noop,
        pinned: true,
        selected: false,
        session: { sessionId: 's-pin', title: 'Pinned task', updatedAt: 100 },
      }),
    )
    const pinIcon = pinnedTree.container.queryAll(
      (node) => node.type === 'NativeIcon' && node.props.name === 'pin-fill',
    )
    expect(pinIcon.length).toBe(1)

    const onCreateSession = vi.fn()
    const wsTree = await render(
      createElement(WorkspaceItem, {
        active: false,
        collapsed: false,
        label: 'Repo',
        onCreateSession,
        onPress: noop,
        workspaceKey: 'ws:repo',
      }),
    )
    const createBtn = wsTree.container.queryAll(
      (node) =>
        node.type === 'Pressable' &&
        String(node.props.accessibilityLabel ?? '').includes('Repo') &&
        node.props.onPress === onCreateSession,
    )[0]
    expect(createBtn).toBeDefined()
    fireEvent.press(createBtn!)
    expect(onCreateSession).toHaveBeenCalledTimes(1)
  })
})
