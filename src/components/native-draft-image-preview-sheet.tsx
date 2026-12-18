import { formatAttachmentBytes } from '@/components/attachment-policy'
import type { DraftImage } from '@/components/composer-types'
import { tapFeedback } from '@/components/haptics'
import { NativeIcon } from '@/components/native-icon'
import { format, t as message } from '@/locale'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import { Image } from 'expo-image'
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

/**
 * Full-screen zoomable pre-send draft attachment inspector with prev/next stepping and one-tap removal.
 */
export function NativeDraftImagePreviewSheet({
  images,
  index,
  onChangeIndex,
  onClose,
  onRemove,
}: {
  readonly images: readonly DraftImage[]
  readonly index: number | undefined
  readonly onChangeIndex: (nextIndex: number) => void
  readonly onClose: () => void
  readonly onRemove: (removeIndex: number) => void
}): React.JSX.Element | null {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const insets = useSafeAreaInsets()
  const { height, width } = useWindowDimensions()
  if (index === undefined || images.length === 0) return null
  const safeIndex = Math.min(Math.max(0, index), images.length - 1)
  const current = images[safeIndex]
  if (!current) return null

  const title = format('composer.previewAttachmentTitle', {
    current: safeIndex + 1,
    total: images.length,
  })

  return (
    <Modal animationType="fade" onRequestClose={onClose} transparent visible>
      <View
        style={[
          s.backdrop,
          { paddingTop: Math.max(24, insets.top + 12), paddingBottom: Math.max(24, insets.bottom + 12) },
        ]}
      >
        <View style={s.topBar}>
          <View style={s.titleCol}>
            <Text numberOfLines={1} style={s.title}>
              {title}
            </Text>
            <Text numberOfLines={1} style={s.meta}>
              {`${current.name ?? current.mediaType} · ${formatAttachmentBytes(current.bytes)}`}
            </Text>
          </View>
          {images.length > 1 ? (
            <View style={s.stepRow}>
              <Pressable
                accessibilityRole="button"
                disabled={safeIndex === 0}
                onPress={() => {
                  tapFeedback()
                  onChangeIndex(Math.max(0, safeIndex - 1))
                }}
                style={({ pressed }) => [s.iconBtn, safeIndex === 0 && s.disabled, pressed && s.pressed]}
              >
                <NativeIcon color={theme.colors.onScrim} name="chevron-left-outline" size={20} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={safeIndex >= images.length - 1}
                onPress={() => {
                  tapFeedback()
                  onChangeIndex(Math.min(images.length - 1, safeIndex + 1))
                }}
                style={({ pressed }) => [s.iconBtn, safeIndex >= images.length - 1 && s.disabled, pressed && s.pressed]}
              >
                <NativeIcon color={theme.colors.onScrim} name="chevron-right-outline" size={20} />
              </Pressable>
            </View>
          ) : null}
          <Pressable
            accessibilityLabel={message('common.close')}
            accessibilityRole="button"
            onPress={onClose}
            style={({ pressed }) => [s.iconBtn, pressed && s.pressed]}
          >
            <NativeIcon color={theme.colors.onScrim} name="close-outline" size={22} />
          </Pressable>
        </View>
        <ScrollView
          bouncesZoom
          centerContent
          contentContainerStyle={s.zoomCanvas}
          maximumZoomScale={4}
          minimumZoomScale={1}
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          style={s.zoomScroll}
        >
          <Image
            accessibilityLabel={current.name ?? title}
            cachePolicy="memory-disk"
            contentFit="contain"
            source={{ uri: current.uri }}
            style={[
              s.fullImage,
              { height: Math.max(260, Math.round(height * 0.62)), width: Math.max(240, width - 32) },
            ]}
          />
        </ScrollView>
        <View style={s.bottomBar}>
          <Text numberOfLines={1} style={s.hint}>
            {message('composer.previewAttachmentZoomHint')}
          </Text>
          <Pressable
            accessibilityLabel={message('composer.previewAttachmentRemove')}
            accessibilityRole="button"
            onPress={() => {
              tapFeedback()
              onRemove(safeIndex)
            }}
            style={({ pressed }) => [s.removeBtn, pressed && s.pressed]}
          >
            <NativeIcon color={theme.colors.danger} name="trash-outline" size={15} />
            <Text style={s.removeText}>{message('composer.previewAttachmentRemove')}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  )
}

const makeStyles = (theme: AppTheme) =>
  StyleSheet.create({
    backdrop: {
      backgroundColor: theme.colors.overlayMedia,
      flex: 1,
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 44,
    },
    topBar: { alignItems: 'center', flexDirection: 'row', gap: 8 },
    titleCol: { flex: 1, gap: 2, minWidth: 0 },
    title: { color: theme.colors.onScrim, fontSize: 15, fontWeight: '600', lineHeight: 20 },
    meta: { color: theme.colors.onScrim, fontSize: 12, lineHeight: 16, opacity: 0.78 },
    stepRow: { alignItems: 'center', flexDirection: 'row', gap: 4 },
    iconBtn: { alignItems: 'center', height: 38, justifyContent: 'center', width: 38 },
    zoomScroll: { flex: 1, marginVertical: 12 },
    zoomCanvas: { alignItems: 'center', flexGrow: 1, justifyContent: 'center' },
    fullImage: { height: 420, width: 340 },
    bottomBar: { alignItems: 'center', flexDirection: 'row', gap: 12, justifyContent: 'space-between' },
    hint: { color: theme.colors.onScrim, flex: 1, fontSize: 12, lineHeight: 16, opacity: 0.75 },
    removeBtn: {
      alignItems: 'center',
      backgroundColor: theme.colors.dangerSoft,
      borderRadius: theme.radius.pill,
      flexDirection: 'row',
      gap: 6,
      minHeight: 36,
      paddingHorizontal: 12,
      paddingVertical: 6,
    },
    removeText: { color: theme.colors.danger, fontSize: 13, fontWeight: '600', lineHeight: 18 },
    disabled: { opacity: 0.35 },
    pressed: { opacity: 0.65 },
  })
