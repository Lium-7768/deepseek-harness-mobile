import { createElement } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render } from './support/native-testing'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MobileApi } from '@/api/mobile-api'
import { queryKeys } from '@/api/query-keys'
import { darkTheme } from '@/theme'

vi.mock('react-native', () => ({
  View: 'View',
  Text: 'Text',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  ActivityIndicator: 'ActivityIndicator',
  StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
  Alert: { alert: vi.fn() },
  Keyboard: { dismiss: vi.fn() },
  Platform: { OS: 'ios', select: (options: Record<string, unknown>) => options.ios },
  useWindowDimensions: () => ({ width: 393, height: 852, fontScale: 1 }),
}))
vi.mock('expo-router', () => ({ router: { push: vi.fn(), replace: vi.fn() } }))
vi.mock('expo-image', () => ({ Image: 'Image' }))
vi.mock('expo-notifications', () => ({
  getPermissionsAsync: vi.fn(),
  requestPermissionsAsync: vi.fn(),
  setNotificationChannelAsync: vi.fn(),
}))
vi.mock('expo-clipboard', () => ({ hasStringAsync: vi.fn(async () => false), getStringAsync: vi.fn(async () => '') }))
vi.mock('expo-haptics', () => ({
  impactAsync: vi.fn(),
  notificationAsync: vi.fn(),
  ImpactFeedbackStyle: { Light: 'light' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning' },
}))
vi.mock('@/theme/hooks', () => ({
  useAppTheme: () => darkTheme,
  useThemedStyles: (factory: (theme: unknown) => unknown) => factory(darkTheme),
}))
vi.mock('@/components/native-icon', () => ({ NativeIcon: 'NativeIcon' }))
vi.mock('@/components/native-menu-panel', () => ({ NativeMenuPanel: 'NativeMenuPanel' }))
vi.mock('@/components/native-composer-assist-bar', () => ({ NativeComposerAssistBar: 'NativeComposerAssistBar' }))
vi.mock('@/components/use-composer-attachments', () => ({
  useComposerAttachments: () => ({
    chooseImageSource: vi.fn(),
    draftImages: [],
    pasteClipboardImage: vi.fn(),
    setDraftImages: vi.fn(),
  }),
}))
vi.mock('@/components/workspace-composer-menus', () => ({ WorkspaceComposerMenus: 'WorkspaceComposerMenus' }))
vi.mock('@/components/native-draft-image-preview-sheet', () => ({
  NativeDraftImagePreviewSheet: 'NativeDraftImagePreviewSheet',
}))
vi.mock('@/components/native-plan-chip', () => ({ NativePlanChip: 'NativePlanChip' }))
vi.mock('@/components/native-session-quick-actions', () => ({ NativeSessionQuickActions: 'NativeSessionQuickActions' }))
vi.mock('@/components/haptics', () => ({ tapFeedback: vi.fn(), warnFeedback: vi.fn() }))
vi.mock('@/state/completion-notices', () => ({ requestCompletionPermission: vi.fn() }))
vi.mock('@/state/snackbar', () => ({ showSnackbar: vi.fn() }))
vi.mock('@/state/offline-outbox', () => ({
  useOfflineOutboxStore: { getState: () => ({ enqueue: vi.fn() }) },
}))

import { WorkspaceComposer } from '@/components/workspace-composer'
import { useSessionActions } from '@/features/session/use-session-actions'

afterEach(() => {
  cleanup()
})

describe('P0 regressions', () => {
  it('uses onAccent (white) on dark danger/stop surfaces instead of dark onBrand', async () => {
    expect(darkTheme.colors.textOnAccent).toBe('rgb(255, 255, 255)')
    const tree = await render(
      createElement(WorkspaceComposer, {
        onSend: vi.fn(async () => undefined),
        onCancel: vi.fn(),
        running: true,
        sending: false,
      }),
    )
    const stopIcon = tree.container.queryAll((node) => node.type === 'NativeIcon' && node.props.name === 'stop-fill')[0]
    expect(stopIcon?.props.color).toBe(darkTheme.colors.onAccent)
  })

  it('invalidates the 4-part sessionModels key for the target session after slash-command execution', async () => {
    const cache = new QueryClient()
    const targetKey = queryKeys.sessionModels('https://gw.example', 'dev-1', 'sess-a')
    const otherKey = queryKeys.sessionModels('https://gw.example', 'dev-1', 'sess-b')
    cache.setQueryData(targetKey, { models: [] })
    cache.setQueryData(otherKey, { models: [] })

    const client = {
      executeCommand: vi.fn().mockResolvedValue({
        executed: true,
        commandId: 'cmd-1',
        result: { kind: 'ok', text: 'switched' },
      }),
    } as unknown as MobileApi

    let actions!: ReturnType<typeof useSessionActions>
    function Harness() {
      actions = useSessionActions(client, 'sess-a', () => undefined)
      return null
    }
    await render(createElement(QueryClientProvider, { client: cache }, createElement(Harness)))
    await act(async () => {
      await actions.send.mutateAsync([{ type: 'text', text: '/model test' }])
    })

    expect(cache.getQueryState(targetKey)?.isInvalidated).toBe(true)
    expect(cache.getQueryState(otherKey)?.isInvalidated).toBe(false)
  })

  it('surfaces a visible warning chip when session permission is danger-full-access', async () => {
    const tree = await render(
      createElement(WorkspaceComposer, {
        onSend: vi.fn(async () => undefined),
        onSelectPermission: vi.fn(),
        permissions: {
          currentValue: 'danger-full-access',
          options: [
            { value: 'workspace-write', name: 'workspace-write' },
            { value: 'danger-full-access', name: 'danger-full-access' },
          ],
        },
        sessionId: 's-perm',
      }),
    )
    const chip = tree.container.queryAll(
      (node) => node.type === 'Pressable' && node.props.accessibilityLabel === '完全访问',
    )[0]
    expect(chip).toBeDefined()
  })
})
