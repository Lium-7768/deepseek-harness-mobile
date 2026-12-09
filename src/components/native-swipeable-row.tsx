import { tapFeedback } from '@/components/haptics'
import { horizontalSwipeDecision } from '@/components/pinch-zoom-logic'
import { useCallback, useMemo } from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

const SWIPE_SPRING = { damping: 22, stiffness: 260, mass: 0.7 }

export function NativeSwipeableRow({
  children,
  disabled = false,
  onSwipeLeft,
  onSwipeRight,
  style,
}: {
  children: React.ReactNode
  disabled?: boolean
  onSwipeLeft?: () => void
  onSwipeRight?: () => void
  style?: StyleProp<ViewStyle>
}): React.JSX.Element {
  const offsetX = useSharedValue(0)
  const hasLeft = onSwipeLeft !== undefined
  const hasRight = onSwipeRight !== undefined

  const commitSwipe = useCallback(
    (dx: number, dy: number) => {
      const decision = horizontalSwipeDecision(dx, dy, 56)
      if (decision === 'left' && onSwipeLeft) {
        tapFeedback()
        onSwipeLeft()
      } else if (decision === 'right' && onSwipeRight) {
        tapFeedback()
        onSwipeRight()
      }
    },
    [onSwipeLeft, onSwipeRight],
  )

  const panGesture = useMemo(() => {
    const leftActivation = hasLeft ? -18 : -9999
    const rightActivation = hasRight ? 18 : 9999
    return Gesture.Pan()
      .enabled(!disabled && (hasLeft || hasRight))
      .activeOffsetX([leftActivation, rightActivation])
      .failOffsetY([-16, 16])
      .onUpdate((event) => {
        'worklet'
        const dx = event.translationX
        if ((dx < 0 && !hasLeft) || (dx > 0 && !hasRight)) {
          offsetX.value = 0
          return
        }
        offsetX.value = Math.max(-76, Math.min(76, dx * 0.65))
      })
      .onEnd((event) => {
        'worklet'
        offsetX.value = withSpring(0, SWIPE_SPRING)
        scheduleOnRN(commitSwipe, event.translationX, event.translationY)
      })
      .onFinalize(() => {
        'worklet'
        if (offsetX.value !== 0) {
          offsetX.value = withSpring(0, SWIPE_SPRING)
        }
      })
  }, [commitSwipe, disabled, hasLeft, hasRight, offsetX])

  const animatedStyle = useAnimatedStyle(() => {
    'worklet'
    return {
      transform: [{ translateX: offsetX.value }],
    }
  })

  if (disabled || (!hasLeft && !hasRight)) {
    return <View style={style}>{children}</View>
  }

  return (
    <GestureDetector gesture={panGesture}>
      <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>
    </GestureDetector>
  )
}
