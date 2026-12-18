import { createElement, type ReactNode } from 'react'
import { vi } from 'vitest'

vi.mock('@shopify/flash-list', () => ({
  FlashList: (props: {
    data?: readonly unknown[]
    ListHeaderComponent?: unknown
    ListFooterComponent?: unknown
    ListEmptyComponent?: unknown
    renderItem?: (info: { item: unknown; index: number; target: string }) => ReactNode
    getItemType?: (item: unknown, index: number) => string | number | undefined
    keyExtractor?: (item: unknown, index: number) => string
  }) => {
    const items = props.data ?? []
    const renderNode = (comp: unknown): ReactNode =>
      typeof comp === 'function' ? createElement(comp as () => React.JSX.Element) : (comp as ReactNode)
    return createElement(
      'FlashList',
      props,
      renderNode(props.ListHeaderComponent),
      ...(items.length > 0 && props.renderItem
        ? items.map((item, index) => {
            props.getItemType?.(item, index)
            const key = props.keyExtractor ? props.keyExtractor(item, index) : String(index)
            return createElement('ListRow', { key }, props.renderItem?.({ item, index, target: 'Cell' }))
          })
        : [renderNode(props.ListEmptyComponent)]),
      renderNode(props.ListFooterComponent),
    )
  },
}))

vi.mock('react-native-keyboard-controller', () => ({
  KeyboardProvider: ({ children }: { children?: ReactNode }) => children ?? null,
  KeyboardAvoidingView: (props: { children?: ReactNode } & Record<string, unknown>) =>
    createElement('KeyboardAvoidingView', props, props.children),
}))

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  SafeAreaProvider: ({ children }: { children?: ReactNode }) => children ?? null,
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
