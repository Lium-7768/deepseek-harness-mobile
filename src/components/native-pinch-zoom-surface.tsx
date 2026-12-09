import { useCallback, useMemo } from 'react'
import { StyleSheet } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

const MIN_SCALE = 1
const MAX_SCALE = 4
const DOUBLE_TAP_SCALE = 2.4
const ZOOM_SPRING = { damping: 24, stiffness: 240, mass: 0.75 }

export function NativePinchZoomSurface({
  children,
  onPullDownClose,
}: {
  children: React.ReactNode
  onPullDownClose?: () => void
}): React.JSX.Element {
  const scale = useSharedValue(1)
  const savedScale = useSharedValue(1)
  const translateX = useSharedValue(0)
  const translateY = useSharedValue(0)
  const savedTranslateX = useSharedValue(0)
  const savedTranslateY = useSharedValue(0)

  const triggerPullDownClose = useCallback(() => {
    onPullDownClose?.()
  }, [onPullDownClose])

  const composedGesture = useMemo(() => {
    const pinch = Gesture.Pinch()
      .onStart(() => {
        'worklet'
        savedScale.value = scale.value
      })
      .onUpdate((event) => {
        'worklet'
        const raw = savedScale.value * event.scale
        const clamped = raw < MIN_SCALE ? MIN_SCALE : raw > MAX_SCALE ? MAX_SCALE : raw
        scale.value = clamped
        if (clamped <= 1.01) {
          translateX.value = 0
          translateY.value = 0
          savedTranslateX.value = 0
          savedTranslateY.value = 0
        }
      })
      .onEnd(() => {
        'worklet'
        if (scale.value <= 1.02) {
          scale.value = withSpring(1, ZOOM_SPRING)
          savedScale.value = 1
          translateX.value = withSpring(0, ZOOM_SPRING)
          translateY.value = withSpring(0, ZOOM_SPRING)
          savedTranslateX.value = 0
          savedTranslateY.value = 0
        } else {
          savedScale.value = scale.value
        }
      })

    const pan = Gesture.Pan()
      .minPointers(1)
      .maxPointers(2)
      .onStart(() => {
        'worklet'
        savedTranslateX.value = translateX.value
        savedTranslateY.value = translateY.value
      })
      .onUpdate((event) => {
        'worklet'
        if (scale.value > 1.02) {
          translateX.value = savedTranslateX.value + event.translationX
          translateY.value = savedTranslateY.value + event.translationY
        } else if (event.translationY > 0 && Math.abs(event.translationY) > Math.abs(event.translationX)) {
          translateY.value = event.translationY * 0.55
        }
      })
      .onEnd((event) => {
        'worklet'
        if (scale.value <= 1.02) {
          const shouldClose =
            onPullDownClose !== undefined &&
            event.translationY > 92 &&
            Math.abs(event.translationY) > Math.abs(event.translationX) * 1.4
          translateX.value = withSpring(0, ZOOM_SPRING)
          translateY.value = withSpring(0, ZOOM_SPRING)
          savedTranslateX.value = 0
          savedTranslateY.value = 0
          if (shouldClose) {
            scheduleOnRN(triggerPullDownClose)
          }
        } else {
          savedTranslateX.value = translateX.value
          savedTranslateY.value = translateY.value
        }
      })

    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .maxDuration(260)
      .onEnd(() => {
        'worklet'
        const next = scale.value > 1.05 ? 1 : DOUBLE_TAP_SCALE
        scale.value = withSpring(next, ZOOM_SPRING)
        savedScale.value = next
        translateX.value = withSpring(0, ZOOM_SPRING)
        translateY.value = withSpring(0, ZOOM_SPRING)
        savedTranslateX.value = 0
        savedTranslateY.value = 0
      })

    return Gesture.Simultaneous(doubleTap, pinch, pan)
  }, [
    onPullDownClose,
    savedScale,
    savedTranslateX,
    savedTranslateY,
    scale,
    translateX,
    translateY,
    triggerPullDownClose,
  ])

  const animatedLayerStyle = useAnimatedStyle(() => {
    'worklet'
    return {
      transform: [{ translateX: translateX.value }, { translateY: translateY.value }, { scale: scale.value }],
    }
  })

  return (
    <GestureDetector gesture={composedGesture}>
      <Animated.View style={styles.surface}>
        <Animated.View style={[styles.transformLayer, animatedLayerStyle]}>{children}</Animated.View>
      </Animated.View>
    </GestureDetector>
  )
}

const styles = StyleSheet.create({
  surface: { alignItems: 'center', flex: 1, justifyContent: 'center', overflow: 'hidden', width: '100%' },
  transformLayer: { alignItems: 'center', flex: 1, justifyContent: 'center', width: '100%' },
})
