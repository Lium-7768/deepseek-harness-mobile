import { createElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from './support/native-testing'

vi.mock('react-native', () => ({
  View: 'View',
  Text: 'Text',
  Pressable: 'Pressable',
  StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
  Platform: { OS: 'ios', select: (options: Record<string, unknown>) => options.ios },
}))
vi.mock('@/theme/hooks', async () => {
  const { themes } = await import('@/theme')
  return {
    useAppTheme: () => themes.light,
    useThemedStyles: (factory: (theme: unknown) => unknown) => factory(themes.light),
  }
})
vi.mock('@/components/native-action-button', () => ({
  NativeActionButton: (props: { label: string; onPress: () => void }) =>
    createElement('Pressable', { accessibilityLabel: props.label, onPress: props.onPress }),
}))
vi.spyOn(console, 'error').mockImplementation(() => undefined)

import { SurfaceErrorBoundary } from '@/components/surface-error-boundary'
import { clearDiagnosticEvents, getDiagnosticEvents } from '@/telemetry/crash-reporter'

afterEach(async () => {
  await cleanup()
  clearDiagnosticEvents()
})

describe('SurfaceErrorBoundary', () => {
  const texts = (renderer: Awaited<ReturnType<typeof render>>): string[] =>
    renderer.container.queryAll((node) => node.type === 'Text').map((node) => String(node.props.children))

  it('isolates render errors, records telemetry, and recovers on retry or resetKey change', async () => {
    let shouldThrow = true
    const UnstableView = (): React.JSX.Element => {
      if (shouldThrow) throw new Error('corrupt card')
      return createElement('Text', null, 'healthy transcript')
    }

    const onDismiss = vi.fn()
    const renderer = await render(
      createElement(SurfaceErrorBoundary, { onDismiss, resetKey: 'session-1' }, createElement(UnstableView)),
    )
    expect(texts(renderer)).toContain('此区域渲染异常')
    const events = getDiagnosticEvents()
    expect(events.length).toBeGreaterThanOrEqual(1)
    expect(events[0]?.message).toContain('corrupt card')

    const closeBtn = renderer.container.queryAll((node) => node.props.accessibilityLabel === '关闭')[0]!
    await act(async () => {
      fireEvent.press(closeBtn)
    })
    expect(onDismiss).toHaveBeenCalledTimes(1)

    shouldThrow = false
    await renderer.rerender(
      createElement(SurfaceErrorBoundary, { onDismiss, resetKey: 'session-2' }, createElement(UnstableView)),
    )
    expect(texts(renderer)).toContain('healthy transcript')
  })
})
