import { type MobileApi, mobileErrorMessage } from '@/api/mobile-api'
import { queryKeys } from '@/api/query-keys'
import { NativeIcon } from '@/components/native-icon'
import { NativePinchZoomSurface } from '@/components/native-pinch-zoom-surface'
import { format, t as message } from '@/locale'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import type { MobileImageAttachmentPayload, MobileImageAttachmentRef } from '@/types/mobile'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { File, Paths } from 'expo-file-system'
import { Image, type ImageSource } from 'expo-image'
import * as Sharing from 'expo-sharing'
import { useMemo, useState } from 'react'
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

type Props = {
  api: MobileApi
  sessionId: string
  event: Record<string, unknown> | undefined
}

/**
 * Renders images referenced by a durable visible message.
 *
 * Streams raw binary bytes directly into `expo-image` (SDWebImage / Glide) disk+memory cache
 * via the authenticated `/raw` attachment endpoint so large Base64 strings never sit in the
 * Hermes JS heap during conversation scrolling, falling back to JSON attachment reads only
 * on legacy gateways or on-demand native share sheet export.
 */
export function NativeMessageAttachments({ api, sessionId, event }: Props): React.JSX.Element | null {
  const styles = useThemedStyles(makeStyles)
  const attachments = useMemo(() => imageAttachmentsFromEvent(event), [event])
  if (attachments.length === 0) return null
  return (
    <View style={styles.rail}>
      {attachments.map((attachment) => (
        <NativeMessageAttachment
          key={attachment.attachmentId}
          api={api}
          sessionId={sessionId}
          attachment={attachment}
        />
      ))}
    </View>
  )
}

function NativeMessageAttachment({
  api,
  sessionId,
  attachment,
}: {
  api: MobileApi
  sessionId: string
  attachment: MobileImageAttachmentRef
}): React.JSX.Element {
  const theme = useAppTheme()
  const styles = useThemedStyles(makeStyles)
  const insets = useSafeAreaInsets()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [needsFallback, setNeedsFallback] = useState(false)

  const rawSource = useMemo<ImageSource | undefined>(() => {
    if (typeof api.rawAttachmentSource !== 'function') return undefined
    return api.rawAttachmentSource(sessionId, attachment.attachmentId)
  }, [api, attachment.attachmentId, sessionId])

  const useJsonQuery = rawSource === undefined || needsFallback
  const image = useQuery({
    queryKey: queryKeys.sessionAttachment(sessionId, attachment.attachmentId),
    queryFn: ({ signal }) => api.withSignal(signal).readAttachment(sessionId, attachment.attachmentId),
    enabled: useJsonQuery,
    staleTime: Infinity,
  })

  const fallbackUri =
    image.data === undefined ? undefined : `data:${image.data.attachment.mediaType};base64,${image.data.data}`
  const activeSource: ImageSource | undefined =
    fallbackUri !== undefined ? { uri: fallbackUri } : useJsonQuery ? undefined : rawSource
  const label = attachment.name ?? message('attachment.historyImages')

  const insetStyles = useMemo(
    () =>
      StyleSheet.create({
        closeOffset: {
          right: Math.max(insets.right + 16, 16),
          top: Math.max(insets.top + 8, 16),
        },
        footerOffset: {
          paddingBottom: Math.max(insets.bottom, 16),
        },
      }),
    [insets.bottom, insets.right, insets.top],
  )

  const share = async (): Promise<void> => {
    if (sharing) return
    setSharing(true)
    try {
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert(message('attachment.shareUnsupportedTitle'), message('attachment.shareUnsupportedBody'))
        return
      }
      const payload =
        image.data ??
        (await queryClient.fetchQuery<MobileImageAttachmentPayload>({
          queryKey: queryKeys.sessionAttachment(sessionId, attachment.attachmentId),
          queryFn: ({ signal }) => api.withSignal(signal).readAttachment(sessionId, attachment.attachmentId),
          staleTime: Infinity,
        }))
      const extension = extensionFor(payload.attachment.mediaType)
      const fileName = `dsh-${safeFileStem(payload.attachment.name ?? payload.attachment.attachmentId)}.${extension}`
      const file = new File(Paths.cache, fileName)
      file.create({ overwrite: true })
      file.write(payload.data, { encoding: 'base64' })
      try {
        await Sharing.shareAsync(file.uri, {
          dialogTitle: message('attachment.shareAction'),
          mimeType: payload.attachment.mediaType,
        })
      } finally {
        try {
          if (file.exists) file.delete()
        } catch {
          // Ignore temporary share cache cleanup errors.
        }
      }
    } catch (error) {
      Alert.alert(
        message('attachment.shareFailedTitle'),
        mobileErrorMessage(error, message('attachment.shareFailedBody')),
      )
    } finally {
      setSharing(false)
    }
  }

  const isBusy = useJsonQuery && image.isPending
  return (
    <>
      <Pressable
        android_ripple={{ borderless: false }}
        accessibilityRole="button"
        accessibilityLabel={format('attachment.open', { label })}
        accessibilityState={{ busy: isBusy }}
        onPress={() => {
          if (activeSource !== undefined) setOpen(true)
          else if (image.isError) void image.refetch()
        }}
        style={({ pressed }) => [styles.thumbnailFrame, pressed && styles.pressed]}
      >
        {activeSource !== undefined ? (
          <Image
            accessibilityLabel={label}
            cachePolicy="memory-disk"
            contentFit="cover"
            onError={() => {
              if (!useJsonQuery) setNeedsFallback(true)
            }}
            recyclingKey={`${sessionId}:${attachment.attachmentId}`}
            source={activeSource}
            style={styles.thumbnail}
            transition={120}
          />
        ) : isBusy ? (
          <ActivityIndicator color={theme.colors.accent} />
        ) : (
          <View style={styles.loadFailure}>
            <NativeIcon name="paperclip-outline" size={20} color={theme.colors.inkMuted} />
            <Text style={styles.loadFailureText}>{message('attachment.tapToRetry')}</Text>
          </View>
        )}
      </Pressable>
      {useJsonQuery && image.isError ? (
        <Text style={styles.error}>{mobileErrorMessage(image.error, message('attachment.loadFailed'))}</Text>
      ) : null}
      {activeSource !== undefined ? (
        <Modal animationType="fade" transparent visible={open} onRequestClose={() => setOpen(false)}>
          <View style={styles.modalBackdrop}>
            <Pressable
              android_ripple={{ borderless: false }}
              accessibilityRole="button"
              accessibilityLabel={message('attachment.closePreview')}
              onPress={() => setOpen(false)}
              style={[styles.closeButton, insetStyles.closeOffset]}
            >
              <NativeIcon name="close-outline" size={22} color={theme.colors.onScrim} />
            </Pressable>
            <NativePinchZoomSurface onPullDownClose={() => setOpen(false)}>
              <Image
                accessibilityLabel={label}
                cachePolicy="memory-disk"
                contentFit="contain"
                source={activeSource}
                style={styles.fullImage}
              />
            </NativePinchZoomSurface>
            <View style={[styles.previewFooter, insetStyles.footerOffset]}>
              <Text numberOfLines={1} style={styles.caption}>
                {label}
              </Text>
              <Pressable
                android_ripple={{ borderless: false }}
                accessibilityRole="button"
                accessibilityLabel={message('attachment.shareAction')}
                accessibilityState={{ busy: sharing }}
                disabled={sharing}
                onPress={() => void share()}
                style={({ pressed }) => [styles.shareButton, pressed && styles.pressed]}
              >
                <NativeIcon name="link-outline" size={16} color={theme.colors.onScrim} />
                <Text style={styles.shareText}>
                  {sharing ? message('attachment.preparing') : message('attachment.share')}
                </Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  )
}

/** Extracts only typed durable image blocks from an ordinary visible message event. */
export function imageAttachmentsFromEvent(event: Record<string, unknown> | undefined): MobileImageAttachmentRef[] {
  const data = recordOf(event?.data)
  const msg = recordOf(data?.message)
  const content = msg?.content
  if (!Array.isArray(content)) return []
  const seen = new Set<string>()
  const images: MobileImageAttachmentRef[] = []
  for (const block of content) {
    const value = recordOf(block)
    const attachment = value?.type === 'image' ? recordOf(value.attachment) : undefined
    if (
      attachment === undefined ||
      typeof attachment.attachmentId !== 'string' ||
      typeof attachment.mediaType !== 'string' ||
      !isImageMediaType(attachment.mediaType) ||
      !isPositiveInteger(attachment.bytes) ||
      !isPositiveInteger(attachment.width) ||
      !isPositiveInteger(attachment.height) ||
      seen.has(attachment.attachmentId)
    )
      continue
    seen.add(attachment.attachmentId)
    images.push({
      attachmentId: attachment.attachmentId,
      mediaType: attachment.mediaType,
      bytes: attachment.bytes,
      width: attachment.width,
      height: attachment.height,
      ...(typeof attachment.name === 'string' && attachment.name.trim() ? { name: attachment.name } : {}),
    })
  }
  return images
}

function recordOf(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined
}

function isImageMediaType(value: string): value is MobileImageAttachmentRef['mediaType'] {
  return value === 'image/gif' || value === 'image/jpeg' || value === 'image/png' || value === 'image/webp'
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}

function extensionFor(mediaType: MobileImageAttachmentRef['mediaType']): string {
  return mediaType === 'image/jpeg' ? 'jpg' : mediaType.slice('image/'.length)
}

function safeFileStem(value: string): string {
  const normalized = value.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '')
  return normalized || 'attachment'
}

const makeStyles = (theme: AppTheme) =>
  StyleSheet.create({
    rail: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm, marginTop: theme.spacing.sm },
    thumbnailFrame: {
      alignItems: 'center',
      backgroundColor: theme.colors.surfaceMuted,
      borderColor: theme.colors.border,
      // `MessageImage .frame`: `border-radius: var(--dsw-radius-xl)` (20), not the card
      // radius — an attached image reads as its own surface, not as a card.
      borderRadius: theme.radius.xl,
      borderWidth: StyleSheet.hairlineWidth,
      height: 168,
      justifyContent: 'center',
      overflow: 'hidden',
      width: 168,
    },
    thumbnail: { height: '100%', width: '100%' },
    loadFailure: { alignItems: 'center', gap: 5 },
    loadFailureText: { color: theme.colors.inkTertiary, fontSize: 12, lineHeight: 18 },
    error: { color: theme.colors.danger, fontSize: 12, lineHeight: 18, maxWidth: 168 },
    modalBackdrop: {
      alignItems: 'center',
      backgroundColor: theme.colors.overlayMedia,
      flex: 1,
      justifyContent: 'center',
      padding: 18,
    },
    closeButton: {
      alignItems: 'center',
      height: theme.touch.iconButton,
      justifyContent: 'center',
      position: 'absolute',
      width: theme.touch.iconButton,
      zIndex: 2,
    },
    fullImage: { flex: 1, width: '100%' },
    previewFooter: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 10,
      maxWidth: '100%',
      width: '100%',
    },
    caption: { color: theme.colors.onScrim, flex: 1, fontSize: 13, lineHeight: 20 },
    shareButton: {
      alignItems: 'center',
      borderColor: theme.colors.borderOnMedia,
      borderRadius: theme.radius.pill,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 5,
      minHeight: 34,
      paddingHorizontal: 11,
    },
    shareText: { color: theme.colors.onScrim, fontSize: 12, fontWeight: '600', lineHeight: 18 },
    pressed: { opacity: 0.65 },
  })
