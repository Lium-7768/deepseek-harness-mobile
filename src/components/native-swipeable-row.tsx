import { tapFeedback } from '@/components/haptics'
import { horizontalSwipeDecision } from '@/components/pinch-zoom-logic'
import { useRef, useState } from 'react'
import { View, type GestureResponderEvent, type StyleProp, type ViewStyle } from 'react-native'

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
  const [offsetX, setOffsetX] = useState(0)
  const startRef = useRef<{ x: number; y: number } | null>(null)

  if (disabled || (onSwipeLeft === undefined && onSwipeRight === undefined)) {
    return <View style={style}>{children}</View>
  }

  const onMoveShouldSet = (e: GestureResponderEvent): boolean => {
    const t = e.nativeEvent.touches?.[0]
    if (!t) return false
    if (!startRef.current) {
      startRef.current = { x: t.pageX, y: t.pageY }
      return false
    }
    const dx = t.pageX - startRef.current.x
    const dy = t.pageY - startRef.current.y
    if (dx < 0 && !onSwipeLeft) return false
    if (dx > 0 && !onSwipeRight) return false
    return Math.abs(dx) > 18 && Math.abs(dx) > Math.abs(dy) * 1.6
  }

  const onTouchStart = (e: GestureResponderEvent) => {
    const t = e.nativeEvent.touches?.[0]
    if (t) startRef.current = { x: t.pageX, y: t.pageY }
  }

  const onMove = (e: GestureResponderEvent) => {
    const t = e.nativeEvent.touches?.[0]
    if (!t || !startRef.current) return
    const dx = t.pageX - startRef.current.x
    if (dx < 0 && !onSwipeLeft) return
    if (dx > 0 && !onSwipeRight) return
    const damped = Math.max(-76, Math.min(76, dx * 0.65))
    setOffsetX(damped)
  }

  const onEnd = (e: GestureResponderEvent) => {
    const changed = e.nativeEvent.changedTouches?.[0]
    if (changed && startRef.current) {
      const dx = changed.pageX - startRef.current.x
      const dy = changed.pageY - startRef.current.y
      const decision = horizontalSwipeDecision(dx, dy, 56)
      if (decision === "left" && onSwipeLeft) {
        tapFeedback()
        onSwipeLeft()
      } else if (decision === "right" && onSwipeRight) {
        tapFeedback()
        onSwipeRight()
      }
    }
    startRef.current = null
    setOffsetX(0)
  }

  return (
    <View
      onMoveShouldSetResponder={onMoveShouldSet}
      onResponderMove={onMove}
      onResponderRelease={onEnd}
      onResponderTerminate={() => {
        startRef.current = null
        setOffsetX(0)
      }}
      onTouchStart={onTouchStart}
      style={[style, offsetX !== 0 ? { transform: [{ translateX: offsetX }] } : null]}
    >
      {children}
    </View>
  )
}
