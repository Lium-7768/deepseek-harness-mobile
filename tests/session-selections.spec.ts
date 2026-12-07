import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PERMISSION_CONFIRMATION_TIMEOUT } from '@/components/permission-confirmation'

const mocks = vi.hoisted(() => ({
  refs: [] as { current: unknown }[],
  cursor: 0,
  alert: vi.fn(),
  invalidate: vi.fn().mockResolvedValue(undefined),
  syncStatus: 'connected' as 'connected' | 'connecting' | 'disconnected',
}))
vi.mock('react', () => ({
  useEffect: (effect: () => () => void) => {
    effect()
  },
  useRef(value: unknown) {
    const index = mocks.cursor++
    return (mocks.refs[index] ??= { current: value })
  },
}))
vi.mock('react-native', () => ({ Alert: { alert: mocks.alert } }))
vi.mock('@/state/mobile-sync', () => ({
  useMobileSyncStore: (selector: (state: { status: string }) => unknown) => selector({ status: mocks.syncStatus }),
}))
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: mocks.invalidate }),
  useMutation: (options: {
    mutationFn(value: unknown): Promise<unknown>
    onSuccess(result: unknown, variables: unknown): Promise<void>
    onError(error: unknown): void
  }) => ({
    isPending: false,
    async mutateAsync(value: unknown) {
      try {
        const result = await options.mutationFn(value)
        await options.onSuccess(result, value)
        return result
      } catch (error) {
        options.onError(error)
        throw error
      }
    },
  }),
}))
import { useSessionSelections } from '@/hooks/use-session-selections'
import type { MobileApi } from '@/api/mobile-api'

function render(state: Parameters<typeof useSessionSelections>[0]) {
  mocks.cursor = 0
  return useSessionSelections(state)
}
const permissions = {
  currentValue: 'workspace-write',
  options: ['workspace-write', 'read-only', 'danger-full-access'].map((value) => ({ value, name: value })),
}
const createState = () => ({
  client: {
    executeCommand: vi.fn().mockResolvedValue({ executed: true, commandId: 'cmd-1', result: { kind: 'success' } }),
    sendMessage: vi.fn().mockResolvedValue({}),
    selectSessionModel: vi.fn().mockResolvedValue({}),
    selectSessionPreset: vi.fn().mockResolvedValue({}),
  } as unknown as MobileApi,
  sessionId: 'one',
  permissions,
  eventsError: false,
  eventsPending: false,
  eventsStale: false,
  status: 'idle',
  unavailable: false,
})
const flush = async () => {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

describe('production session selection controller', () => {
  afterEach(() => {
    vi.useRealTimers()
  })
  beforeEach(() => {
    mocks.refs = []
    mocks.cursor = 0
    mocks.alert.mockClear()
    mocks.invalidate.mockClear()
    mocks.syncStatus = 'connected'
  })
  it('sends no full-access command before destructive confirmation; cancellation is a no-op', async () => {
    const state = createState()
    const selection = render(state)
    selection.selectPermission('danger-full-access')
    expect(state.client.executeCommand).not.toHaveBeenCalled()
    const buttons = mocks.alert.mock.calls[0][2]
    expect(buttons[1].style).toBe('destructive')
    buttons[0].onPress()
    await flush()
    expect(state.client.executeCommand).not.toHaveBeenCalled()
    selection.selectPermission('danger-full-access')
    mocks.alert.mock.calls[1][2][1].onPress()
    await flush()
    expect(state.client.executeCommand).toHaveBeenCalledExactlyOnceWith('one', '/permission danger-full-access')
  })
  it('rechecks session identity and running state after the confirmation opens', async () => {
    const state = createState()
    render(state).selectPermission('danger-full-access')
    render({ ...state, status: 'running' })
    mocks.alert.mock.calls[0][2][1].onPress()
    await flush()
    expect(state.client.executeCommand).not.toHaveBeenCalled()
    render(state).selectPermission('danger-full-access')
    render({ ...state, sessionId: 'two' })
    mocks.alert.mock.calls[1][2][1].onPress()
    await flush()
    expect(state.client.executeCommand).not.toHaveBeenCalled()
  })
  it('ignores current values and prevents two immediate permission/model/preset submissions', async () => {
    const state = createState()
    const selection = render(state)
    selection.selectPermission('workspace-write')
    expect(state.client.executeCommand).not.toHaveBeenCalled()
    selection.selectPermission('read-only')
    selection.selectPermission('read-only')
    selection.selectModel({ provider: 'a', model: 'b' })
    selection.selectPreset('ptc')
    await flush()
    expect(state.client.executeCommand).toHaveBeenCalledTimes(1)
    expect(state.client.selectSessionModel).not.toHaveBeenCalled()
    expect(state.client.selectSessionPreset).not.toHaveBeenCalled()
  })
  it.each(['disconnected', 'connecting'] as const)(
    'locks an idle cached session while %s and unlocks after reconnection',
    async (status) => {
      const state = createState()
      mocks.syncStatus = status
      const disconnected = render(state)
      expect(disconnected.permissionLocked).toBe(true)
      disconnected.selectPermission('read-only')
      expect(state.client.executeCommand).not.toHaveBeenCalled()
      mocks.syncStatus = 'connected'
      const connected = render(state)
      expect(connected.permissionLocked).toBe(false)
      connected.selectPermission('read-only')
      await flush()
      expect(state.client.executeCommand).toHaveBeenCalledTimes(1)
    },
  )
  it('rechecks stream connectivity when full access is confirmed', async () => {
    const state = createState()
    render(state).selectPermission('danger-full-access')
    mocks.syncStatus = 'disconnected'
    render(state)
    mocks.alert.mock.calls[0][2][1].onPress()
    await flush()
    expect(state.client.executeCommand).not.toHaveBeenCalled()
  })
  it('recovers when another native alert swallows the prompt, and ignores the expired confirmation', async () => {
    vi.useFakeTimers()
    const state = createState()
    const selection = render(state)
    selection.selectPermission('danger-full-access')
    const expired = mocks.alert.mock.calls[0][2][1].onPress
    selection.selectPermission('read-only')
    expect(state.client.executeCommand).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(PERMISSION_CONFIRMATION_TIMEOUT)
    selection.selectPermission('danger-full-access')
    const current = mocks.alert.mock.calls[1][2][1].onPress
    expired()
    expect(state.client.executeCommand).not.toHaveBeenCalled()
    // Do not replace a newer confirmation with the old alert's expiry notice.
    expect(mocks.alert).toHaveBeenCalledTimes(2)
    current()
    current()
    await vi.advanceTimersByTimeAsync(0)
    expect(state.client.executeCommand).toHaveBeenCalledExactlyOnceWith('one', '/permission danger-full-access')
  })
  it('explains an expired confirmation without sending or authorizing full access', async () => {
    vi.useFakeTimers()
    const state = createState()
    const selection = render(state)
    selection.selectPermission('danger-full-access')
    const expired = mocks.alert.mock.calls[0][2][1].onPress
    await vi.advanceTimersByTimeAsync(PERMISSION_CONFIRMATION_TIMEOUT)
    expired()
    expect(state.client.executeCommand).not.toHaveBeenCalled()
    expect(mocks.alert).toHaveBeenLastCalledWith(
      '权限确认已失效',
      '本次确认已过期或会话已切换，权限未修改。请重新选择权限并确认。',
    )
    selection.selectPermission('danger-full-access')
    mocks.alert.mock.calls[2][2][1].onPress()
    await vi.advanceTimersByTimeAsync(0)
    expect(state.client.executeCommand).toHaveBeenCalledTimes(1)
  })
  it('releases the gate if the native Alert throws without sending full-access', async () => {
    const state = createState()
    mocks.alert.mockImplementationOnce(() => {
      throw new Error('Native presenter unavailable')
    })
    const selection = render(state)
    selection.selectPermission('danger-full-access')
    expect(state.client.executeCommand).not.toHaveBeenCalled()
    selection.selectPermission('read-only')
    await flush()
    expect(state.client.executeCommand).toHaveBeenCalledExactlyOnceWith('one', '/permission read-only')
  })
  it('surfaces desktop command error when /permission execution fails', async () => {
    const state = createState()
    vi.mocked(state.client.executeCommand).mockResolvedValueOnce({
      executed: true,
      commandId: 'cmd-err',
      result: { kind: 'error', text: '当前沙箱策略已由管理员锁定' },
    })
    const selection = render(state)
    selection.selectPermission('read-only')
    await flush()
    expect(mocks.alert).toHaveBeenCalledWith('权限切换失败', expect.stringContaining('当前沙箱策略已由管理员锁定'))
  })
})
