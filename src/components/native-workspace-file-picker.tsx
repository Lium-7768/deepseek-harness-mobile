import { FlashList } from '@shopify/flash-list'
import { formatFileMention } from '@/components/mention-logic'
import { NativeIcon } from '@/components/native-icon'
import { t as message } from '@/locale'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import type { MobileReferenceFileCandidate, MobileReferencePayload } from '@/types/mobile'
import { useEffect, useState } from 'react'
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

export function NativeWorkspaceFilePicker({
  lookup,
  onClose,
  onPick,
  open,
}: {
  lookup: (query: string, signal: AbortSignal) => Promise<MobileReferencePayload>
  onClose: () => void
  onPick: (mention: string, isDirectory: boolean) => void
  open: boolean
}): React.JSX.Element | null {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const insets = useSafeAreaInsets()
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [files, setFiles] = useState<MobileReferenceFileCandidate[]>([])

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    setLoading(true)
    const timer = setTimeout(() => {
      void lookup(query.trim(), controller.signal)
        .then((payload) => {
          if (!controller.signal.aborted) setFiles(payload.files ?? [])
        })
        .catch(() => {
          if (!controller.signal.aborted) setFiles([])
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false)
        })
    }, 150)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [lookup, open, query])

  if (!open) return null

  return (
    <Modal animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet" visible={open}>
      <View style={s.root}>
        <View style={s.header}>
          <Text style={s.title}>{message('composer.workspacePickerTitle')}</Text>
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
          <NativeIcon name="search-outline" size={16} color={theme.colors.inkTertiary} />
          <TextInput
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            clearButtonMode="while-editing"
            onChangeText={setQuery}
            placeholder={message('composer.workspacePickerSearch')}
            placeholderTextColor={theme.colors.inkFaint}
            style={s.searchInput}
            value={query}
          />
          {loading ? <ActivityIndicator size="small" color={theme.colors.accent} /> : null}
        </View>
        <FlashList
          getItemType={(item) => item.kind}
          contentContainerStyle={[s.list, { paddingBottom: Math.max(24, insets.bottom + 12) }]}
          data={files}
          keyboardShouldPersistTaps="handled"
          keyExtractor={(item) => `${item.kind}:${item.path}`}
          ListEmptyComponent={
            loading ? null : (
              <View style={s.empty}>
                <Text style={s.emptyText}>{message('composer.workspacePickerEmpty')}</Text>
              </View>
            )
          }
          renderItem={({ item }) => {
            const isDirectory = item.kind === 'directory'
            const baseName = item.path.split('/').filter(Boolean).at(-1) ?? item.path
            return (
              <View style={s.rowWrap}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    if (isDirectory) {
                      const nextPrefix = item.path.endsWith('/') ? item.path : `${item.path}/`
                      setQuery(nextPrefix)
                    } else {
                      const mention = formatFileMention(item.path, 'file', false)
                      if (mention !== undefined) {
                        onPick(mention, false)
                        onClose()
                      }
                    }
                  }}
                  style={({ pressed }) => [s.rowMain, pressed && s.pressed]}
                >
                  <NativeIcon
                    name={isDirectory ? 'folder-open-outline' : 'deliver-doc'}
                    size={16}
                    color={isDirectory ? theme.colors.accent : theme.colors.inkMuted}
                  />
                  <View style={s.rowText}>
                    <Text numberOfLines={1} style={s.rowLabel}>
                      {baseName}
                    </Text>
                    <Text numberOfLines={1} style={s.rowPath}>
                      {item.path}
                    </Text>
                  </View>
                </Pressable>
                {isDirectory ? (
                  <Pressable
                    accessibilityRole="button"
                    hitSlop={8}
                    onPress={() => {
                      const mention = formatFileMention(item.path, 'directory', false)
                      if (mention !== undefined) {
                        onPick(mention, true)
                        onClose()
                      }
                    }}
                    style={({ pressed }) => [s.insertDirBtn, pressed && s.pressed]}
                  >
                    <NativeIcon name="plus-outline" size={16} color={theme.colors.inkTertiary} />
                  </Pressable>
                ) : null}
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
      marginTop: 12,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    searchInput: { color: theme.colors.ink, flex: 1, fontSize: 14, lineHeight: 20, paddingVertical: 2 },
    list: { paddingHorizontal: 16, paddingVertical: 10 },
    rowWrap: {
      alignItems: 'center',
      borderBottomColor: theme.colors.borderHairline,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
    },
    rowMain: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 10, minHeight: 48, paddingVertical: 8 },
    rowText: { flex: 1, gap: 2, minWidth: 0 },
    rowLabel: { color: theme.colors.ink, fontSize: 14, lineHeight: 20 },
    rowPath: { color: theme.colors.inkTertiary, fontSize: 12, lineHeight: 16 },
    insertDirBtn: { alignItems: 'center', height: 36, justifyContent: 'center', width: 36 },
    empty: { alignItems: 'center', paddingTop: 40 },
    emptyText: { color: theme.colors.inkMuted, fontSize: 13, lineHeight: 20 },
    pressed: { opacity: 0.6 },
  })
