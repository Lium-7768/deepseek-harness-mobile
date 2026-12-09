import { type MobileApi } from '@/api/mobile-api'
import { tapFeedback } from '@/components/haptics'
import { NativeActionButton } from '@/components/native-action-button'
import { NativeIcon } from '@/components/native-icon'
import { NativePinchZoomSurface } from '@/components/native-pinch-zoom-surface'
import { NativeMarkdown } from '@/components/native-markdown'
import { SurfaceErrorBoundary } from '@/components/surface-error-boundary'
import { format, t as message } from '@/locale'
import { showSnackbar } from '@/state/snackbar'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import { MONOSPACE_FONT } from '@/theme/platform'
import { File, Paths } from 'expo-file-system'
import { Image } from 'expo-image'
import * as Sharing from 'expo-sharing'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'

const IMAGE_EXTENSIONS = /\.(png|jpe?g|gif|webp|bmp|heic|heif)$/i
const MARKDOWN_EXTENSIONS = /\.(md|mdx|markdown)$/i
const BINARY_EXTENSIONS = /\.(pdf|docx?|xlsx?|pptx?|zip|tar|gz|tgz|7z|rar|mp3|mp4|mov|wav|sqlite3?|db|ipa|dmg)$/i
const SHARE_CHUNK_BYTES = 1024 * 1024
const SHARE_MAX_BYTES = 25 * 1024 * 1024
const PREVIEW_CACHE_PREFIX = 'dsh-preview-'
const STALE_PREVIEW_MAX_AGE_MS = 30 * 60 * 1000
let sweptStalePreviewsOnBoot = false

function deletePreviewFileQuietly(target: File): void {
  try {
    if (target.exists) target.delete()
  } catch {
    // Ignore cache deletion races when OS already purged temporary storage.
  }
}

function sweepStalePreviewCacheFilesOnce(): void {
  if (sweptStalePreviewsOnBoot) return
  sweptStalePreviewsOnBoot = true
  try {
    const now = Date.now()
    for (const entry of Paths.cache.list()) {
      if (!(entry instanceof File) || !entry.name.startsWith(PREVIEW_CACHE_PREFIX)) continue
      const match = /^dsh-preview-(\d+)-/.exec(entry.name)
      const createdAt = match ? Number(match[1]) : 0
      if (!Number.isFinite(createdAt) || now - createdAt >= STALE_PREVIEW_MAX_AGE_MS) {
        deletePreviewFileQuietly(entry)
      }
    }
  } catch {
    // Ignore if cache directory has not been initialized yet.
  }
}

function formatByteSize(bytes: number | undefined): string {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function sanitizeFileName(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9._\-\u4e00-\u9fa5]/g, '_')
  return cleaned === '' ? 'deliverable.bin' : cleaned
}

export function NativeDeliverablePreviewSheet({
  api,
  file,
  onClose,
  sessionId,
}: {
  api: MobileApi
  file: { path: string; description?: string } | undefined
  onClose: () => void
  sessionId: string
}): React.JSX.Element | null {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [textContent, setTextContent] = useState<string | undefined>(undefined)
  const [nextLineOffset, setNextLineOffset] = useState<number>(1)
  const [eof, setEof] = useState(true)
  const [imageUri, setImageUri] = useState<string | undefined>(undefined)
  const [binaryMeta, setBinaryMeta] = useState<{ mediaType: string; size?: number } | undefined>(undefined)
  const [errorText, setErrorText] = useState<string | undefined>(undefined)
  const [renderMarkdown, setRenderMarkdown] = useState(true)
  const trackedCacheFilesRef = useRef<Set<File>>(new Set())
  const sharingActiveRef = useRef(false)
  const deferredFlushRef = useRef(false)

  const flushTrackedCacheFiles = useCallback(() => {
    if (sharingActiveRef.current) {
      deferredFlushRef.current = true
      return
    }
    deferredFlushRef.current = false
    for (const cached of trackedCacheFilesRef.current) {
      deletePreviewFileQuietly(cached)
    }
    trackedCacheFilesRef.current.clear()
  }, [])

  useEffect(() => {
    sweepStalePreviewCacheFilesOnce()
    return () => {
      flushTrackedCacheFiles()
    }
  }, [flushTrackedCacheFiles])

  const fileName = useMemo(() => {
    if (!file) return ''
    const slash = Math.max(file.path.lastIndexOf('/'), file.path.lastIndexOf('\\'))
    return slash >= 0 ? file.path.slice(slash + 1) : file.path
  }, [file])

  const isMarkdown = useMemo(() => MARKDOWN_EXTENSIONS.test(fileName), [fileName])

  const downloadToCacheFile = useCallback(
    async (targetPath: string, name: string): Promise<{ uri: string; mediaType: string; size?: number }> => {
      const cacheFile = new File(Paths.cache, `${PREVIEW_CACHE_PREFIX}${Date.now()}-${sanitizeFileName(name)}`)
      cacheFile.create({ overwrite: true })
      trackedCacheFilesRef.current.add(cacheFile)
      let offset = 0
      let mediaType = 'application/octet-stream'
      let totalSize: number | undefined
      while (offset < SHARE_MAX_BYTES) {
        const chunk = await api.readSessionFileBytes(sessionId, targetPath, {
          offset,
          maxBytes: SHARE_CHUNK_BYTES,
        })
        mediaType = chunk.mediaType || mediaType
        totalSize = chunk.size ?? totalSize
        if (chunk.byteLength > 0 && chunk.data.length > 0) {
          cacheFile.write(chunk.data, { encoding: 'base64', append: offset > 0 })
        }
        offset += chunk.byteLength
        if (chunk.eof || chunk.byteLength === 0) break
      }
      return { uri: cacheFile.uri, mediaType, ...(totalSize === undefined ? {} : { size: totalSize }) }
    },
    [api, sessionId],
  )

  useEffect(() => {
    if (!file) return
    let cancelled = false
    setLoading(true)
    setTextContent(undefined)
    setImageUri(undefined)
    setBinaryMeta(undefined)
    setErrorText(undefined)
    setEof(true)
    setNextLineOffset(1)
    setRenderMarkdown(true)

    void (async () => {
      try {
        if (IMAGE_EXTENSIONS.test(file.path)) {
          const downloaded = await downloadToCacheFile(file.path, fileName)
          if (!cancelled) setImageUri(downloaded.uri)
          return
        }
        if (BINARY_EXTENSIONS.test(file.path)) {
          const probe = await api.readSessionFileBytes(sessionId, file.path, { offset: 0, maxBytes: 512 })
          if (!cancelled) {
            setBinaryMeta({
              mediaType: probe.mediaType,
              ...(probe.size === undefined ? {} : { size: probe.size }),
            })
          }
          return
        }
        try {
          const page = await api.readSessionFile(sessionId, file.path, { offset: 1, limit: 400 })
          if (!cancelled) {
            setTextContent(page.text)
            setEof(page.eof)
            setNextLineOffset(page.offset + page.lines)
          }
        } catch {
          const probe = await api.readSessionFileBytes(sessionId, file.path, { offset: 0, maxBytes: 512 })
          if (!cancelled) {
            setBinaryMeta({
              mediaType: probe.mediaType,
              ...(probe.size === undefined ? {} : { size: probe.size }),
            })
          }
        }
      } catch (error) {
        if (!cancelled) setErrorText(error instanceof Error ? error.message : message('common.retry'))
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()

    return () => {
      cancelled = true
      flushTrackedCacheFiles()
    }
  }, [api, downloadToCacheFile, file, fileName, flushTrackedCacheFiles, sessionId])

  const loadMore = async (): Promise<void> => {
    if (!file || loadingMore || eof) return
    setLoadingMore(true)
    try {
      const page = await api.readSessionFile(sessionId, file.path, { offset: nextLineOffset, limit: 400 })
      setTextContent((prev) => (prev === undefined || prev === '' ? page.text : `${prev}\n${page.text}`))
      setEof(page.eof)
      setNextLineOffset(page.offset + page.lines)
    } catch (error) {
      Alert.alert(message('conversation.deliverableShareFailed'), error instanceof Error ? error.message : '')
    } finally {
      setLoadingMore(false)
    }
  }

  const shareFile = async (): Promise<void> => {
    if (!file || sharing) return
    sharingActiveRef.current = true
    setSharing(true)
    try {
      if (!(await Sharing.isAvailableAsync())) return
      const targetUri = imageUri ?? (await downloadToCacheFile(file.path, fileName)).uri
      await Sharing.shareAsync(targetUri, { dialogTitle: fileName })
    } catch (error) {
      Alert.alert(
        message('conversation.deliverableShareFailed'),
        error instanceof Error ? error.message : message('common.retry'),
      )
    } finally {
      sharingActiveRef.current = false
      setSharing(false)
      if (deferredFlushRef.current) flushTrackedCacheFiles()
    }
  }

  const copyPath = (): void => {
    if (!file) return
    void import('expo-clipboard')
      .then((clipboardMod) => clipboardMod.setStringAsync(file.path))
      .then(() => {
        tapFeedback()
        showSnackbar(message('copy.pathCopied'))
      })
  }

  const copyContent = (): void => {
    if (!textContent) return
    void import('expo-clipboard')
      .then((clipboardMod) => clipboardMod.setStringAsync(textContent))
      .then(() => {
        tapFeedback()
        showSnackbar(message('conversation.copied'))
      })
  }

  return (
    <Modal animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet" visible={file !== undefined}>
      <SurfaceErrorBoundary onDismiss={onClose} resetKey={file?.path}>
        <View style={s.root}>
          <View style={s.header}>
            <View style={s.headerTitleWrap}>
              <Text numberOfLines={1} style={s.title}>
                {fileName}
              </Text>
              {file ? (
                <Text numberOfLines={1} style={s.subtitle}>
                  {file.path}
                </Text>
              ) : null}
            </View>
            {isMarkdown && textContent !== undefined ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setRenderMarkdown((v) => !v)}
                style={({ pressed }) => [s.pillBtn, pressed && s.pressed]}
              >
                <Text style={s.pillText}>
                  {renderMarkdown
                    ? message('conversation.deliverableRawToggle')
                    : message('conversation.deliverableRenderedToggle')}
                </Text>
              </Pressable>
            ) : null}
            {textContent !== undefined ? (
              <Pressable
                accessibilityLabel={message('conversation.copyMessage')}
                accessibilityRole="button"
                hitSlop={8}
                onPress={copyContent}
                style={({ pressed }) => [s.iconBtn, pressed && s.pressed]}
              >
                <NativeIcon name="copy-outline" size={18} color={theme.colors.ink} />
              </Pressable>
            ) : (
              <Pressable
                accessibilityLabel={message('conversation.copyPath')}
                accessibilityRole="button"
                hitSlop={8}
                onPress={copyPath}
                style={({ pressed }) => [s.iconBtn, pressed && s.pressed]}
              >
                <NativeIcon name="link-outline" size={18} color={theme.colors.ink} />
              </Pressable>
            )}
            <Pressable
              accessibilityLabel={message('conversation.shareDeliverable')}
              accessibilityRole="button"
              disabled={sharing}
              hitSlop={8}
              onPress={() => void shareFile()}
              style={({ pressed }) => [s.iconBtn, pressed && s.pressed]}
            >
              {sharing ? (
                <ActivityIndicator size="small" color={theme.colors.accent} />
              ) : (
                <NativeIcon name="download-outline" size={18} color={theme.colors.ink} />
              )}
            </Pressable>
            <Pressable
              accessibilityLabel={message('common.close')}
              accessibilityRole="button"
              hitSlop={8}
              onPress={onClose}
              style={({ pressed }) => [s.iconBtn, pressed && s.pressed]}
            >
              <NativeIcon name="close-outline" size={20} color={theme.colors.ink} />
            </Pressable>
          </View>
          {loading ? (
            <View style={s.center}>
              <ActivityIndicator color={theme.colors.accent} />
              <Text style={s.centerText}>{message('conversation.deliverableLoading')}</Text>
            </View>
          ) : errorText !== undefined ? (
            <View style={s.center}>
              <NativeIcon name="warning-outline" size={24} color={theme.colors.danger} />
              <Text style={s.errorText}>{errorText}</Text>
              <NativeActionButton
                label={message('conversation.copyPath')}
                icon="copy-outline"
                variant="secondary"
                onPress={copyPath}
              />
            </View>
          ) : imageUri !== undefined ? (
            <View style={s.imageWrap}>
              <NativePinchZoomSurface onPullDownClose={onClose}>
                <Image contentFit="contain" source={{ uri: imageUri }} style={s.image} />
              </NativePinchZoomSurface>
            </View>
          ) : binaryMeta !== undefined ? (
            <View style={s.center}>
              <NativeIcon name="deliver-doc" size={28} color={theme.colors.inkMuted} />
              <Text style={s.centerText}>
                {format('conversation.deliverableBinary', {
                  mediaType: binaryMeta.mediaType,
                  size: formatByteSize(binaryMeta.size),
                })}
              </Text>
              <NativeActionButton
                label={message('conversation.shareDeliverable')}
                icon="download-outline"
                onPress={() => void shareFile()}
              />
            </View>
          ) : (
            <ScrollView contentContainerStyle={s.body}>
              {isMarkdown && renderMarkdown ? (
                <NativeMarkdown
                  markdown={textContent ?? ''}
                  onCopyCode={(code) => {
                    void import('expo-clipboard').then((clipboardMod) => clipboardMod.setStringAsync(code))
                  }}
                />
              ) : (
                <Text selectable style={s.code}>
                  {textContent ?? ''}
                </Text>
              )}
              {!eof ? (
                <View style={s.loadMoreWrap}>
                  <NativeActionButton
                    label={message('conversation.deliverableLoadMore')}
                    icon="chevron-down-outline"
                    variant="secondary"
                    disabled={loadingMore}
                    onPress={() => void loadMore()}
                  />
                </View>
              ) : null}
            </ScrollView>
          )}
        </View>
      </SurfaceErrorBoundary>
    </Modal>
  )
}

const makeStyles = (theme: AppTheme) =>
  StyleSheet.create({
    root: { backgroundColor: theme.colors.canvas, flex: 1 },
    header: {
      alignItems: 'center',
      borderBottomColor: theme.colors.borderHairline,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      gap: 4,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    headerTitleWrap: { flex: 1, gap: 2, minWidth: 0 },
    title: { color: theme.colors.ink, fontSize: 15, fontWeight: '600', lineHeight: 20 },
    subtitle: { color: theme.colors.inkTertiary, fontSize: 11, lineHeight: 15 },
    iconBtn: {
      alignItems: 'center',
      height: 36,
      justifyContent: 'center',
      width: 36,
    },
    pillBtn: {
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: theme.radius.pill,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    pillText: { color: theme.colors.inkMuted, fontSize: 12, fontWeight: '500', lineHeight: 16 },
    body: { gap: 12, padding: 16 },
    code: { color: theme.colors.ink, fontFamily: MONOSPACE_FONT, fontSize: 12, lineHeight: 18 },
    loadMoreWrap: { alignItems: 'center', paddingVertical: 12 },
    center: { alignItems: 'center', flex: 1, gap: 14, justifyContent: 'center', paddingHorizontal: 28 },
    centerText: { color: theme.colors.inkMuted, fontSize: 13, lineHeight: 20, textAlign: 'center' },
    errorText: { color: theme.colors.danger, fontSize: 13, lineHeight: 20, textAlign: 'center' },
    imageWrap: { flex: 1, padding: 12 },
    image: { flex: 1, width: '100%' },
    pressed: { opacity: 0.6 },
  })
