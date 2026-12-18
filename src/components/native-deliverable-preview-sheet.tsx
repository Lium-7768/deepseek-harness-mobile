import { type MobileApi } from '@/api/mobile-api'
import {
  codeTokenColor,
  highlightCode,
  inferCodeLanguageFromPath,
  splitHighlightedLines,
  type CodeToken,
} from '@/components/code-highlighting'
import { findDeliverableMatchingLines, parseDeliverableSearchQuery } from '@/components/deliverable-preview-logic'
import { tapFeedback } from '@/components/haptics'
import { useRecentWorkspaceFilesStore } from '@/state/recent-workspace-files'
import { appendWorkspaceReferenceToDraft } from '@/components/markdown-inline-path'
import { NativeActionButton } from '@/components/native-action-button'
import { NativeIcon } from '@/components/native-icon'
import { NativeMarkdown } from '@/components/native-markdown'
import { NativePinchZoomSurface } from '@/components/native-pinch-zoom-surface'
import { SurfaceErrorBoundary } from '@/components/surface-error-boundary'
import { format, t as message } from '@/locale'
import { useComposerDraftStore } from '@/state/composer-drafts'
import { showSnackbar } from '@/state/snackbar'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import { MONOSPACE_FONT } from '@/theme/platform'
import { File, Paths } from 'expo-file-system'
import { Image } from 'expo-image'
import * as Sharing from 'expo-sharing'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

const IMAGE_EXTENSIONS = /\.(png|jpe?g|gif|webp|bmp|heic|heif)$/i
const MARKDOWN_EXTENSIONS = /\.(md|mdx|markdown)$/i
const BINARY_EXTENSIONS = /\.(pdf|docx?|xlsx?|pptx?|zip|tar|gz|tgz|7z|rar|mp3|mp4|mov|wav|sqlite3?|db|ipa|dmg)$/i
const SHARE_CHUNK_BYTES = 1024 * 1024
const SHARE_MAX_BYTES = 25 * 1024 * 1024
const PREVIEW_CACHE_PREFIX = 'dsh-preview-'
const STALE_PREVIEW_MAX_AGE_MS = 30 * 60 * 1000
const CODE_LINE_HEIGHT = 19
let sweptStalePreviewsOnBoot = false

export interface PreviewFileTarget {
  readonly path: string
  readonly description?: string
  readonly line?: number
}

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
  if (bytes < 1024) return `${String(bytes)} B`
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
  onCiteInChat,
  onClose,
  sessionId,
}: {
  api: MobileApi
  file: PreviewFileTarget | undefined
  onCiteInChat?: (path: string, line?: number) => void
  onClose: () => void
  sessionId: string
}): React.JSX.Element | null {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const insets = useSafeAreaInsets()
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [textContent, setTextContent] = useState<string | undefined>(undefined)
  const [startLineOffset, setStartLineOffset] = useState<number>(1)
  const [nextLineOffset, setNextLineOffset] = useState<number>(1)
  const [eof, setEof] = useState(true)
  const [imageUri, setImageUri] = useState<string | undefined>(undefined)
  const [binaryMeta, setBinaryMeta] = useState<{ mediaType: string; size?: number } | undefined>(undefined)
  const [errorText, setErrorText] = useState<string | undefined>(undefined)
  const [renderMarkdown, setRenderMarkdown] = useState(true)
  const [showLineNumbers, setShowLineNumbers] = useState(true)
  const [findOpen, setFindOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [findCursor, setFindCursor] = useState(0)
  const scrollRef = useRef<ScrollView | null>(null)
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
  const codeLanguage = useMemo(() => (file ? inferCodeLanguageFromPath(file.path) : undefined), [file])

  const highlightedLines = useMemo<CodeToken[][]>(() => {
    if (textContent === undefined || (isMarkdown && renderMarkdown)) return []
    const tokens = highlightCode(textContent, codeLanguage)
    return splitHighlightedLines(tokens)
  }, [codeLanguage, isMarkdown, renderMarkdown, textContent])

  const downloadToCacheFile = useCallback(
    async (targetPath: string, name: string): Promise<{ uri: string; mediaType: string; size?: number }> => {
      const cacheFile = new File(Paths.cache, `${PREVIEW_CACHE_PREFIX}${String(Date.now())}-${sanitizeFileName(name)}`)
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
    const initialOffset = file.line !== undefined && file.line > 200 ? Math.max(1, file.line - 80) : 1
    setLoading(true)
    setTextContent(undefined)
    setImageUri(undefined)
    setBinaryMeta(undefined)
    setErrorText(undefined)
    setEof(true)
    setStartLineOffset(initialOffset)
    setNextLineOffset(initialOffset)
    setRenderMarkdown(file.line === undefined)
    setFindOpen(false)
    setFindQuery('')
    setFindCursor(0)
    useRecentWorkspaceFilesStore.getState().recordRecentFile(sessionId, file.path)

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
          const page = await api.readSessionFile(sessionId, file.path, { offset: initialOffset, limit: 400 })
          if (!cancelled) {
            setStartLineOffset(page.offset)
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

  useEffect(() => {
    if (loading || textContent === undefined || file?.line === undefined) return
    const relativeLine = Math.max(0, file.line - startLineOffset)
    const targetY = Math.max(0, (relativeLine - 3) * CODE_LINE_HEIGHT)
    const timer = setTimeout(() => {
      scrollRef.current?.scrollTo({ y: targetY, animated: true })
    }, 60)
    return () => clearTimeout(timer)
  }, [file?.line, loading, startLineOffset, textContent])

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

  const parsedFind = useMemo(() => parseDeliverableSearchQuery(findQuery), [findQuery])
  const findMatches = useMemo(
    () =>
      findOpen && textContent !== undefined
        ? findDeliverableMatchingLines(textContent, findQuery, startLineOffset)
        : [],
    [findOpen, findQuery, startLineOffset, textContent],
  )
  const findMatchSet = useMemo(() => new Set(findMatches), [findMatches])
  const activeFindLine = findMatches.length > 0 ? findMatches[Math.min(findCursor, findMatches.length - 1)] : undefined

  useEffect(() => {
    setFindCursor(0)
  }, [findQuery])

  useEffect(() => {
    if (activeFindLine === undefined) return
    const relativeLine = Math.max(0, activeFindLine - startLineOffset)
    const targetY = Math.max(0, (relativeLine - 3) * CODE_LINE_HEIGHT)
    scrollRef.current?.scrollTo({ y: targetY, animated: true })
  }, [activeFindLine, startLineOffset])

  const citeLineInChat = (targetLine?: number): void => {
    if (!file) return
    if (onCiteInChat) {
      onCiteInChat(file.path, targetLine)
    } else {
      const current = useComposerDraftStore.getState().drafts[sessionId] ?? ''
      useComposerDraftStore
        .getState()
        .setDraft(sessionId, appendWorkspaceReferenceToDraft(current, file.path, targetLine))
    }
    tapFeedback()
    showSnackbar(
      targetLine === undefined
        ? message('conversation.deliverableCitedToast')
        : format('conversation.deliverableCiteLineToast', { line: targetLine }),
    )
    onClose()
  }

  const citeInChat = (): void => citeLineInChat(activeFindLine ?? file?.line)

  const tokenStyle = (kind: CodeToken['kind']) => {
    switch (kind) {
      case 'keyword':
        return s.tokenKeyword
      case 'string':
        return s.tokenString
      case 'comment':
        return s.tokenComment
      case 'constant':
        return s.tokenConstant
      case 'function':
        return s.tokenFunction
      case 'parameter':
        return s.tokenParameter
      default:
        return s.tokenPlain
    }
  }

  const showCodeView = textContent !== undefined && (!isMarkdown || !renderMarkdown)

  return (
    <Modal animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet" visible={file !== undefined}>
      <SurfaceErrorBoundary onDismiss={onClose} resetKey={file?.path}>
        <View style={s.root}>
          <View style={s.header}>
            <View style={s.headerTitleWrap}>
              <Text numberOfLines={1} style={s.title}>
                {file?.line !== undefined ? `${fileName}:${String(file.line)}` : fileName}
              </Text>
              {file ? (
                <Text numberOfLines={1} style={s.subtitle}>
                  {file.path}
                </Text>
              ) : null}
            </View>
            {textContent !== undefined ? (
              <Pressable
                accessibilityLabel={message('conversation.copyMessage')}
                accessibilityRole="button"
                hitSlop={6}
                onPress={copyContent}
                style={({ pressed }) => [s.iconBtn, pressed && s.pressed]}
              >
                <NativeIcon color={theme.colors.inkMuted} name="copy-outline" size={18} />
              </Pressable>
            ) : (
              <Pressable
                accessibilityLabel={message('conversation.copyPath')}
                accessibilityRole="button"
                hitSlop={6}
                onPress={copyPath}
                style={({ pressed }) => [s.iconBtn, pressed && s.pressed]}
              >
                <NativeIcon color={theme.colors.inkMuted} name="link-outline" size={18} />
              </Pressable>
            )}
            <Pressable
              accessibilityLabel={message('common.close')}
              accessibilityRole="button"
              hitSlop={6}
              onPress={onClose}
              style={({ pressed }) => [s.iconBtn, pressed && s.pressed]}
            >
              <NativeIcon color={theme.colors.ink} name="close-outline" size={20} />
            </Pressable>
          </View>
          <View style={s.toolbar}>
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
                accessibilityLabel={message('conversation.deliverableSearchToggle')}
                accessibilityRole="button"
                accessibilityState={{ selected: findOpen }}
                hitSlop={6}
                onPress={() => {
                  if (!findOpen && isMarkdown && renderMarkdown) setRenderMarkdown(false)
                  setFindOpen((v) => !v)
                }}
                style={({ pressed }) => [s.iconBtn, findOpen && s.pillBtnActive, pressed && s.pressed]}
              >
                <NativeIcon
                  color={findOpen ? theme.colors.ink : theme.colors.inkMuted}
                  name="search-outline"
                  size={17}
                />
              </Pressable>
            ) : null}
            {showCodeView ? (
              <Pressable
                accessibilityLabel={message('conversation.deliverableLineNumbers')}
                accessibilityRole="button"
                accessibilityState={{ selected: showLineNumbers }}
                onPress={() => setShowLineNumbers((v) => !v)}
                style={({ pressed }) => [s.pillBtn, showLineNumbers && s.pillBtnActive, pressed && s.pressed]}
              >
                <Text style={[s.pillText, showLineNumbers && s.pillTextActive]}>#</Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityLabel={message('conversation.shareDeliverable')}
              accessibilityRole="button"
              disabled={sharing}
              hitSlop={6}
              onPress={() => void shareFile()}
              style={({ pressed }) => [s.iconBtn, pressed && s.pressed]}
            >
              {sharing ? (
                <ActivityIndicator color={theme.colors.accent} size="small" />
              ) : (
                <NativeIcon color={theme.colors.inkMuted} name="download-outline" size={18} />
              )}
            </Pressable>
            <Pressable
              accessibilityLabel={message('conversation.deliverableCiteInChat')}
              accessibilityRole="button"
              hitSlop={6}
              onPress={citeInChat}
              style={({ pressed }) => [s.pillBtnAccent, pressed && s.pressed]}
            >
              <Text style={s.pillTextAccent}>@</Text>
            </Pressable>
          </View>
          {findOpen && textContent !== undefined ? (
            <View style={s.findBar}>
              <NativeIcon color={theme.colors.inkTertiary} name="search-outline" size={15} />
              <TextInput
                accessibilityLabel={message('conversation.deliverableSearchToggle')}
                autoCapitalize="none"
                autoCorrect={false}
                autoFocus
                onChangeText={setFindQuery}
                placeholder={message('conversation.deliverableSearchPlaceholder')}
                placeholderTextColor={theme.colors.inkFaint}
                style={s.findInput}
                value={findQuery}
              />
              {parsedFind.kind === 'line' && findMatches.length > 0 ? (
                <Text style={s.findCount}>
                  {format('conversation.deliverableJumpLineBadge', { line: parsedFind.line })}
                </Text>
              ) : findQuery.trim() !== '' ? (
                <Text style={s.findCount}>
                  {findMatches.length === 0
                    ? message('conversation.findNoMatch')
                    : format('conversation.findCounter', {
                        current: Math.min(findCursor + 1, findMatches.length),
                        total: findMatches.length,
                      })}
                </Text>
              ) : null}
              {findMatches.length > 1 ? (
                <>
                  <Pressable
                    accessibilityLabel={message('conversation.findPrev')}
                    accessibilityRole="button"
                    hitSlop={6}
                    onPress={() => setFindCursor((c) => (c <= 0 ? findMatches.length - 1 : c - 1))}
                    style={s.findStepBtn}
                  >
                    <NativeIcon color={theme.colors.inkMuted} name="chevron-up-outline" size={16} />
                  </Pressable>
                  <Pressable
                    accessibilityLabel={message('conversation.findNext')}
                    accessibilityRole="button"
                    hitSlop={6}
                    onPress={() => setFindCursor((c) => (c + 1) % findMatches.length)}
                    style={s.findStepBtn}
                  >
                    <NativeIcon color={theme.colors.inkMuted} name="chevron-down-outline" size={16} />
                  </Pressable>
                </>
              ) : null}
            </View>
          ) : null}

          {loading ? (
            <View style={s.center}>
              <ActivityIndicator color={theme.colors.accent} />
              <Text style={s.centerText}>{message('conversation.deliverableLoading')}</Text>
            </View>
          ) : errorText !== undefined ? (
            <View style={s.center}>
              <Text style={s.errorText}>{errorText}</Text>
            </View>
          ) : imageUri !== undefined ? (
            <View style={s.imageWrap}>
              <NativePinchZoomSurface>
                <Image contentFit="contain" source={{ uri: imageUri }} style={s.image} />
              </NativePinchZoomSurface>
            </View>
          ) : binaryMeta !== undefined ? (
            <View style={s.center}>
              <NativeIcon color={theme.colors.inkMuted} name="deliver-doc" size={32} />
              <Text style={s.centerText}>
                {format('conversation.deliverableBinary', {
                  mediaType: binaryMeta.mediaType,
                  size: formatByteSize(binaryMeta.size),
                })}
              </Text>
              <NativeActionButton
                disabled={sharing}
                icon="download-outline"
                label={message('conversation.shareDeliverable')}
                onPress={() => void shareFile()}
              />
            </View>
          ) : (
            <ScrollView
              contentContainerStyle={[s.body, { paddingBottom: Math.max(24, insets.bottom + 12) }]}
              ref={scrollRef}
            >
              {isMarkdown && renderMarkdown ? (
                <NativeMarkdown markdown={textContent ?? ''} />
              ) : (
                <View style={s.codeCard}>
                  {highlightedLines.map((lineTokens, idx) => {
                    const lineNo = startLineOffset + idx
                    const isTargetLine =
                      activeFindLine === lineNo || (activeFindLine === undefined && file?.line === lineNo)
                    const isSecondaryMatch = !isTargetLine && findMatchSet.has(lineNo)
                    return (
                      <View
                        key={`ln-${String(lineNo)}`}
                        style={[s.codeLine, isSecondaryMatch && s.codeLineMatch, isTargetLine && s.codeLineTarget]}
                      >
                        {showLineNumbers ? (
                          <Pressable accessibilityRole="button" hitSlop={4} onPress={() => citeLineInChat(lineNo)}>
                            <Text selectable={false} style={[s.gutterText, isTargetLine && s.gutterTextTarget]}>
                              {String(lineNo)}
                            </Text>
                          </Pressable>
                        ) : null}
                        <Text selectable style={s.codeText}>
                          {lineTokens.length === 0
                            ? ' '
                            : lineTokens.map((tok, tokIdx) => (
                                <Text key={tokIdx} style={tokenStyle(tok.kind)}>
                                  {tok.text}
                                </Text>
                              ))}
                        </Text>
                      </View>
                    )
                  })}
                </View>
              )}
              {!eof ? (
                <View style={s.loadMoreWrap}>
                  <NativeActionButton
                    disabled={loadingMore}
                    icon="chevron-down-outline"
                    label={loadingMore ? message('common.loading') : message('conversation.deliverableLoadMore')}
                    onPress={() => void loadMore()}
                    variant="secondary"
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
    root: { backgroundColor: theme.colors.surface, flex: 1 },
    header: {
      alignItems: 'center',
      borderBottomColor: theme.colors.border,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      gap: 6,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    headerTitleWrap: { flex: 1, gap: 2, minWidth: 0 },
    title: { color: theme.colors.ink, fontSize: 15, fontWeight: '600', lineHeight: 20 },
    subtitle: { color: theme.colors.inkTertiary, fontSize: 11, lineHeight: 15 },
    toolbar: {
      alignItems: 'center',
      borderBottomColor: theme.colors.borderHairline,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    iconBtn: {
      alignItems: 'center',
      borderRadius: theme.radius.control,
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
    pillBtnActive: { backgroundColor: theme.colors.interactiveActive },
    pillBtnAccent: {
      backgroundColor: theme.colors.accentSoft,
      borderRadius: theme.radius.pill,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    pillText: { color: theme.colors.inkMuted, fontSize: 12, fontWeight: '500', lineHeight: 16 },
    pillTextActive: { color: theme.colors.ink, fontWeight: '600' },
    pillTextAccent: { color: theme.colors.accentText, fontSize: 12, fontWeight: '600', lineHeight: 16 },
    body: { gap: 12, padding: 14 },
    codeCard: {
      backgroundColor: theme.colors.codeBackground,
      borderRadius: theme.radius.md,
      paddingVertical: 8,
    },
    codeLine: {
      alignItems: 'flex-start',
      flexDirection: 'row',
      minHeight: CODE_LINE_HEIGHT,
      paddingHorizontal: 10,
    },
    findBar: {
      alignItems: 'center',
      backgroundColor: theme.colors.surfaceMuted,
      borderBottomColor: theme.colors.borderHairline,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 7,
    },
    findInput: { color: theme.colors.ink, flex: 1, fontSize: 13, lineHeight: 18, paddingVertical: 2 },
    findCount: { color: theme.colors.inkTertiary, fontSize: 11, fontVariant: ['tabular-nums'], lineHeight: 15 },
    findStepBtn: { alignItems: 'center', height: 28, justifyContent: 'center', width: 28 },
    codeLineMatch: {
      backgroundColor: theme.colors.surfaceMuted,
    },
    codeLineTarget: {
      backgroundColor: theme.colors.accentSoft,
    },
    gutterText: {
      color: theme.colors.inkFaint,
      fontFamily: MONOSPACE_FONT,
      fontSize: 11,
      lineHeight: CODE_LINE_HEIGHT,
      marginRight: 10,
      minWidth: 32,
      textAlign: 'right',
    },
    gutterTextTarget: { color: theme.colors.accentText, fontWeight: '600' },
    codeText: {
      color: theme.colors.codeForeground,
      flex: 1,
      fontFamily: MONOSPACE_FONT,
      fontSize: 12,
      lineHeight: CODE_LINE_HEIGHT,
    },
    tokenPlain: { color: codeTokenColor(theme) },
    tokenKeyword: { color: codeTokenColor(theme, 'keyword') },
    tokenString: { color: codeTokenColor(theme, 'string') },
    tokenComment: { color: codeTokenColor(theme, 'comment') },
    tokenConstant: { color: codeTokenColor(theme, 'constant') },
    tokenFunction: { color: codeTokenColor(theme, 'function') },
    tokenParameter: { color: codeTokenColor(theme, 'parameter') },
    loadMoreWrap: { alignItems: 'center', paddingVertical: 12 },
    center: { alignItems: 'center', flex: 1, gap: 14, justifyContent: 'center', paddingHorizontal: 28 },
    centerText: { color: theme.colors.inkMuted, fontSize: 13, lineHeight: 20, textAlign: 'center' },
    errorText: { color: theme.colors.danger, fontSize: 13, lineHeight: 20, textAlign: 'center' },
    imageWrap: { flex: 1, padding: 12 },
    image: { flex: 1, width: '100%' },
    pressed: { opacity: 0.6 },
  })
