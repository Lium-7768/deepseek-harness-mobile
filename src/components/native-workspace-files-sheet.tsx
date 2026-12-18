import { FlashList } from '@shopify/flash-list'
import { tapFeedback } from '@/components/haptics'
import { formatFileMention } from '@/components/mention-logic'
import { buildBreadcrumbSegments } from '@/components/workspace-files-logic'
import { NativeIcon } from '@/components/native-icon'
import { t as message } from '@/locale'
import { useRecentWorkspaceFilesStore } from '@/state/recent-workspace-files'
import { showSnackbar } from '@/state/snackbar'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import type { MobileReferenceFileCandidate, MobileReferencePayload } from '@/types/mobile'
import { useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

const EMPTY_PATHS: readonly string[] = []

export function NativeWorkspaceFilesSheet({
  lookup,
  onClose,
  onInsertMention,
  onPreviewFile,
  open,
  sessionId,
  touchedPaths = EMPTY_PATHS,
}: {
  lookup: (query: string, signal: AbortSignal) => Promise<MobileReferencePayload>
  onClose: () => void
  onInsertMention: (mention: string) => void
  onPreviewFile: (file: { path: string; description?: string }) => void
  open: boolean
  sessionId?: string | undefined
  touchedPaths?: readonly string[] | undefined
}): React.JSX.Element | null {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const insets = useSafeAreaInsets()
  const [dirPrefix, setDirPrefix] = useState('')
  const [filterText, setFilterText] = useState('')
  const [loading, setLoading] = useState(false)
  const [items, setItems] = useState<MobileReferenceFileCandidate[]>([])
  const recentBySession = useRecentWorkspaceFilesStore((state) =>
    sessionId ? (state.bySession[sessionId] ?? EMPTY_PATHS) : EMPTY_PATHS,
  )

  const quickPaths = useMemo(() => {
    const seen = new Set<string>()
    const merged: string[] = []
    for (const candidate of [...recentBySession, ...touchedPaths]) {
      const clean = candidate.trim()
      if (!clean || seen.has(clean)) continue
      seen.add(clean)
      merged.push(clean)
      if (merged.length >= 10) break
    }
    return merged
  }, [recentBySession, touchedPaths])

  const effectiveQuery = filterText.trim() !== '' ? filterText.trim() : dirPrefix

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    setLoading(true)
    const timer = setTimeout(() => {
      void lookup(effectiveQuery, controller.signal)
        .then((res) => {
          if (!controller.signal.aborted) {
            const sorted = [...(res.files ?? [])].sort((a, b) => {
              if (a.kind !== b.kind) return a.kind === 'directory' ? -1 : 1
              return a.path.localeCompare(b.path)
            })
            setItems(sorted)
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) setItems([])
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false)
        })
    }, 100)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [effectiveQuery, lookup, open])

  const breadcrumbs = useMemo(() => buildBreadcrumbSegments(dirPrefix), [dirPrefix])

  if (!open) return null

  const copyPath = (path: string): void => {
    void import('expo-clipboard')
      .then((clip) => clip.setStringAsync(path))
      .then(() => {
        tapFeedback()
        showSnackbar(message('conversation.workspaceFilesPathCopied'))
      })
      .catch(() => undefined)
  }

  return (
    <Modal animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet" visible={open}>
      <View style={s.root}>
        <View style={s.header}>
          <Text style={s.title}>{message('conversation.workspaceFilesTitle')}</Text>
          <Pressable
            accessibilityLabel={message('common.close')}
            accessibilityRole="button"
            hitSlop={8}
            onPress={onClose}
            style={({ pressed }) => [s.closeBtn, pressed && s.pressed]}
          >
            <NativeIcon name="close-outline" size={20} color={theme.colors.ink} />
          </Pressable>
        </View>
        <View style={s.searchBar}>
          <NativeIcon name="search-outline" size={15} color={theme.colors.inkTertiary} />
          <TextInput
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="while-editing"
            onChangeText={setFilterText}
            placeholder={message('composer.workspacePickerSearch')}
            placeholderTextColor={theme.colors.inkFaint}
            style={s.searchInput}
            value={filterText}
          />
          {loading ? <ActivityIndicator size="small" color={theme.colors.accent} /> : null}
        </View>
        {filterText.trim() === '' && quickPaths.length > 0 ? (
          <View style={s.quickWrap}>
            <Text style={s.quickHeading}>{message('conversation.workspaceFilesRecentSection')}</Text>
            <ScrollView contentContainerStyle={s.quickRow} horizontal showsHorizontalScrollIndicator={false}>
              {quickPaths.map((qPath) => {
                const base = qPath.split('/').pop() ?? qPath
                return (
                  <View key={`quick:${qPath}`} style={s.quickPill}>
                    <Pressable
                      accessibilityRole="button"
                      onLongPress={() => copyPath(qPath)}
                      onPress={() => onPreviewFile({ path: qPath })}
                      style={({ pressed }) => [s.quickPillMain, pressed && s.pressed]}
                    >
                      <NativeIcon color={theme.colors.accentText} name="deliver-doc" size={13} />
                      <Text numberOfLines={1} style={s.quickPillText}>
                        {base}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityLabel={message('conversation.workspaceFilesInsert')}
                      accessibilityRole="button"
                      hitSlop={6}
                      onPress={() => {
                        const mention = formatFileMention(qPath, 'file', false)
                        if (mention !== undefined) {
                          if (sessionId) {
                            useRecentWorkspaceFilesStore.getState().recordRecentFile(sessionId, qPath)
                          }
                          onInsertMention(mention)
                          onClose()
                        }
                      }}
                      style={({ pressed }) => [s.quickInsertBtn, pressed && s.pressed]}
                    >
                      <NativeIcon color={theme.colors.accent} name="plus-outline" size={13} />
                    </Pressable>
                  </View>
                )
              })}
            </ScrollView>
          </View>
        ) : null}
        {filterText.trim() === '' ? (
          <View style={s.crumbWrap}>
            <ScrollView contentContainerStyle={s.crumbRow} horizontal showsHorizontalScrollIndicator={false}>
              {breadcrumbs.map((crumb, idx) => (
                <Pressable
                  key={crumb.prefix || '__root__'}
                  accessibilityRole="button"
                  onPress={() => setDirPrefix(crumb.prefix)}
                  style={({ pressed }) => [s.crumbChip, pressed && s.pressed]}
                >
                  {idx > 0 ? <Text style={s.crumbSep}>/</Text> : null}
                  <Text style={[s.crumbText, idx === breadcrumbs.length - 1 && s.crumbActive]}>{crumb.label}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}
        <FlashList
          getItemType={(item) => item.kind}
          contentContainerStyle={[s.list, { paddingBottom: Math.max(24, insets.bottom + 12) }]}
          data={items}
          keyboardShouldPersistTaps="handled"
          keyExtractor={(item) => `${item.kind}:${item.path}`}
          ListEmptyComponent={
            loading ? null : (
              <View style={s.empty}>
                <Text style={s.emptyText}>{message('conversation.workspaceFilesEmpty')}</Text>
              </View>
            )
          }
          renderItem={({ item }) => {
            const isDir = item.kind === 'directory'
            const displayName =
              filterText.trim() === '' && dirPrefix !== '' && item.path.startsWith(dirPrefix)
                ? item.path.slice(dirPrefix.length)
                : item.path
            return (
              <View style={s.rowWrap}>
                <Pressable
                  accessibilityRole="button"
                  delayLongPress={320}
                  onLongPress={() => copyPath(item.path)}
                  onPress={() => {
                    if (isDir) {
                      setFilterText('')
                      setDirPrefix(item.path.endsWith('/') ? item.path : `${item.path}/`)
                    } else {
                      if (sessionId) {
                        useRecentWorkspaceFilesStore.getState().recordRecentFile(sessionId, item.path)
                      }
                      onPreviewFile({ path: item.path })
                    }
                  }}
                  style={({ pressed }) => [s.rowMain, pressed && s.pressed]}
                >
                  <NativeIcon
                    name={isDir ? 'folder-open-outline' : 'deliver-doc'}
                    size={16}
                    color={isDir ? theme.colors.accent : theme.colors.inkMuted}
                  />
                  <View style={s.rowText}>
                    <Text numberOfLines={1} style={s.rowTitle}>
                      {displayName || item.path}
                    </Text>
                    {displayName !== item.path ? (
                      <Text numberOfLines={1} style={s.rowSub}>
                        {item.path}
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
                <Pressable
                  accessibilityLabel={message('conversation.workspaceFilesInsert')}
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => {
                    const mention = formatFileMention(item.path, item.kind, false)
                    if (mention !== undefined) {
                      if (!isDir && sessionId) {
                        useRecentWorkspaceFilesStore.getState().recordRecentFile(sessionId, item.path)
                      }
                      onInsertMention(mention)
                      onClose()
                    }
                  }}
                  style={({ pressed }) => [s.insertBtn, pressed && s.pressed]}
                >
                  <NativeIcon name="plus-outline" size={16} color={theme.colors.accent} />
                </Pressable>
              </View>
            )
          }}
        />
      </View>
    </Modal>
  )
}

const makeStyles = (theme: AppTheme) =>
  StyleSheet.create({
    root: { backgroundColor: theme.colors.canvas, flex: 1, paddingTop: 8 },
    header: {
      alignItems: 'center',
      borderBottomColor: theme.colors.borderHairline,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    title: { color: theme.colors.ink, fontSize: 16, fontWeight: '600', lineHeight: 22 },
    closeBtn: { alignItems: 'center', height: 36, justifyContent: 'center', width: 36 },
    searchBar: {
      alignItems: 'center',
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: theme.radius.lg,
      flexDirection: 'row',
      gap: 8,
      marginHorizontal: 16,
      marginTop: 10,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    searchInput: { color: theme.colors.ink, flex: 1, fontSize: 14, lineHeight: 20, paddingVertical: 2 },
    quickWrap: { gap: 6, marginTop: 10 },
    quickHeading: {
      color: theme.colors.inkTertiary,
      fontSize: 11,
      fontWeight: '600',
      lineHeight: 15,
      paddingHorizontal: 16,
    },
    quickRow: { alignItems: 'center', gap: 8, paddingHorizontal: 16 },
    quickPill: {
      alignItems: 'center',
      backgroundColor: theme.colors.surfaceMuted,
      borderColor: theme.colors.border,
      borderRadius: theme.radius.pill,
      borderWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      paddingLeft: 10,
      paddingRight: 6,
      paddingVertical: 4,
    },
    quickPillMain: { alignItems: 'center', flexDirection: 'row', gap: 5, maxWidth: 160 },
    quickPillText: { color: theme.colors.ink, fontSize: 12, fontWeight: '500', lineHeight: 16 },
    quickInsertBtn: { alignItems: 'center', height: 22, justifyContent: 'center', marginLeft: 4, width: 22 },
    crumbWrap: {
      borderBottomColor: theme.colors.borderHairline,
      borderBottomWidth: StyleSheet.hairlineWidth,
      marginTop: 8,
    },
    crumbRow: { alignItems: 'center', gap: 4, paddingHorizontal: 16, paddingVertical: 8 },
    crumbChip: { alignItems: 'center', flexDirection: 'row', gap: 4 },
    crumbSep: { color: theme.colors.inkFaint, fontSize: 13 },
    crumbText: { color: theme.colors.inkMuted, fontSize: 13, lineHeight: 18 },
    crumbActive: { color: theme.colors.ink, fontWeight: '600' },
    list: { paddingHorizontal: 16, paddingVertical: 6 },
    rowWrap: {
      alignItems: 'center',
      borderBottomColor: theme.colors.borderHairline,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
    },
    rowMain: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 10, minHeight: 46, paddingVertical: 8 },
    rowText: { flex: 1, gap: 2, minWidth: 0 },
    rowTitle: { color: theme.colors.ink, fontSize: 14, lineHeight: 20 },
    rowSub: { color: theme.colors.inkTertiary, fontSize: 12, lineHeight: 16 },
    insertBtn: { alignItems: 'center', height: 36, justifyContent: 'center', width: 36 },
    empty: { alignItems: 'center', paddingTop: 40 },
    emptyText: { color: theme.colors.inkMuted, fontSize: 13, lineHeight: 20 },
    pressed: { opacity: 0.6 },
  })
