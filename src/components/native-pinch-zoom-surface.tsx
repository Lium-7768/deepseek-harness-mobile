import { clampZoomScale, pinchDistance } from '@/components/pinch-zoom-logic'
import { useRef, useState } from 'react'
import { StyleSheet, View, type GestureResponderEvent } from 'react-native'

export function NativePinchZoomSurface({
  children,
  onPullDownClose,
}: {
  children: React.ReactNode
  onPullDownClose?: () => void
}): React.JSX.Element {
  const [scale, setScale] = useState(1)
  const [translate, setTranslate] = useState({ x: 0, y: 0 })
  const pinchStartDist = useRef<number | null>(null)
  const pinchBaseScale = useRef(1)
  const panStart = useRef<{ x: number; y: number; baseX: number; baseY: number } | null>(null)
  const lastTapAt = useRef(0)

  const handleGrant = (e: GestureResponderEvent) => {
    const touches = e.nativeEvent.touches ?? []
    if (touches.length >= 2 && touches[0] && touches[1]) {
      pinchStartDist.current = pinchDistance(touches[0], touches[1])
      pinchBaseScale.current = scale
      panStart.current = null
      return
    }
    const now = Date.now()
    if (now - lastTapAt.current < 260) {
      lastTapAt.current = 0
      if (scale > 1.05) {
        setScale(1)
        setTranslate({ x: 0, y: 0 })
      } else {
        setScale(2.2)
      }
      return
    }
    lastTapAt.current = now
    if (touches[0]) {
      panStart.current = {
        x: touches[0].pageX,
        y: touches[0].pageY,
        baseX: translate.x,
        baseY: translate.y,
      }
    }
  }

  const handleMove = (e: GestureResponderEvent) => {
    const touches = e.nativeEvent.touches ?? []
    if (touches.length >= 2 && touches[0] && touches[1]) {
      const dist = pinchDistance(touches[0], touches[1])
      if (pinchStartDist.current === null || pinchStartDist.current < 4) {
        pinchStartDist.current = dist
        pinchBaseScale.current = scale
        return
      }
      const nextScale = clampZoomScale((pinchBaseScale.current * dist) / pinchStartDist.current)
      setScale(nextScale)
      if (nextScale <= 1.02) setTranslate({ x: 0, y: 0 })
      return
    }
    if (touches.length === 1 && touches[0] && panStart.current) {
      const dx = touches[0].pageX - panStart.current.x
      const dy = touches[0].pageY - panStart.current.y
      if (scale > 1.05) {
        setTranslate({ x: panStart.current.baseX + dx, y: panStart.current.baseY + dy })
      } else if (dy > 0 && Math.abs(dy) > Math.abs(dx) * 1.3) {
        setTranslate({ x: 0, y: dy * 0.65 })
      }
    }
  }

  const handleRelease = () => {
    pinchStartDist.current = null
    if (scale <= 1.05) {
      if (translate.y > 95 && onPullDownClose) {
        setTranslate({ x: 0, y: 0 })
        setScale(1)
        onPullDownClose()
        return
      }
      setScale(1)
      setTranslate({ x: 0, y: 0 })
    }
    panStart.current = null
  }

  return (
    <View
      onResponderGrant={handleGrant}
      onResponderMove={handleMove}
      onResponderRelease={handleRelease}
      onResponderTerminate={handleRelease}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      style={styles.surface}
    >
      <View
        style={[
          styles.transformLayer,
          { transform: [{ translateX: translate.x }, { translateY: translate.y }, { scale }] },
        ]}
      >
        {children}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  surface: { alignItems: 'center', flex: 1, justifyContent: 'center', overflow: 'hidden', width: '100%' },
  transformLayer: { alignItems: 'center', flex: 1, justifyContent: 'center', width: '100%' },
})
