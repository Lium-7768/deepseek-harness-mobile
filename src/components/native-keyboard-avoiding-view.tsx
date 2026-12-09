import { Platform, type ViewProps } from 'react-native'
import { KeyboardAvoidingView as ControllerKeyboardAvoidingView } from 'react-native-keyboard-controller'

export interface NativeKeyboardAvoidingViewProps extends ViewProps {
  readonly behavior?: 'height' | 'padding' | 'position' | 'translate-with-padding'
  readonly enabled?: boolean
  readonly keyboardVerticalOffset?: number
}

/**
 * Display-link synchronized keyboard avoiding container powered by `react-native-keyboard-controller`.
 *
 * Uses UI-thread `translate-with-padding` on iOS by default so conversation composers track
 * 120Hz ProMotion keyboard animations and interactive swipe-dismiss smoothly.
 */
export function NativeKeyboardAvoidingView({
  behavior,
  children,
  enabled = true,
  keyboardVerticalOffset = 0,
  style,
  ...rest
}: NativeKeyboardAvoidingViewProps): React.JSX.Element {
  const resolvedBehavior = behavior ?? (Platform.OS === 'ios' ? 'translate-with-padding' : 'padding')
  return (
    <ControllerKeyboardAvoidingView
      {...rest}
      behavior={resolvedBehavior}
      enabled={enabled}
      keyboardVerticalOffset={keyboardVerticalOffset}
      style={style}
    >
      {children}
    </ControllerKeyboardAvoidingView>
  )
}
