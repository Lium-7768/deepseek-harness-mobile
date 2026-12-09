import { NativeIcon } from '@/components/native-icon'
import {
  buildPromptOutline,
  searchTranscriptEntries,
  type TranscriptOutlineItem,
} from '@/components/session-search-logic'
import type { TranscriptListEntry } from '@/hooks/use-conversation-transcript'
import { t as message } from '@/locale'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import { FlashList } from '@shopify/flash-list'
import { useMemo, useState } from 'react'
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'

export function NativeSessionOutlineSheet({
  invertedEntries,
  onClose,
  onJump,
  open,
}: {
  invertedEntries: readonly TranscriptListEntry[]
  onClose: () => void
  onJump: (target: { entryKey: string; invertedIndex: number }) => void
  open: boolean
}): React.JSX.Element | null {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const [query, setQuery] = useState('')

  const prompts = useMemo(() => (open ? buildPromptOutline(invertedEntries) : []), [invertedEntries, open])
  const searchMatches = useMemo(
    () => (open && query.trim() !== '' ? searchTranscriptEntries(invertedEntries, query) : []),
    [invertedEntries, open, query],
  )

  if (!open) return null
  const searching = query.trim().length > 0
  const items: TranscriptOutlineItem[] = searching ? searchMatches : prompts

  return (
    <Modal animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet" visible={open}>
      <View style={s.root}>
        <View style={s.header}>
          <Text style={s.title}>{message('conversation.outlineTitle')}</Text>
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
            clearButtonMode="while-editing"
            onChangeText={setQuery}
            placeholder={message('conversation.outlineSearchPlaceholder')}
            placeholderTextColor={theme.colors.inkFaint}
            style={s.searchInput}
            value={query}
          />
          {searching ? (
            <Pressable hitSlop={8} onPress={() => setQuery('')} style={s.clearBtn}>
              <NativeIcon name="close-fill" size={14} color={theme.colors.inkTertiary} />
            </Pressable>
          ) : null}
        </View>
        <View style={s.sectionHead}>
          <Text style={s.sectionTitle}>
            {searching ? message('conversation.outlineMatchesTab') : message('conversation.outlinePromptsTab')}
          </Text>
          <Text style={s.sectionCount}>{items.length}</Text>
        </View>
        <FlashList
          getItemType={(item) => item.kind}
          contentContainerStyle={s.list}
          data={items}
          keyboardShouldPersistTaps="handled"
          keyExtractor={(item, idx) => `${item.entryKey}:${idx}`}
          ListEmptyComponent={
            <View style={s.empty}>
              <Text style={s.emptyText}>
                {searching ? message('conversation.outlineEmptyMatches') : message('conversation.outlineEmptyPrompts')}
              </Text>
            </View>
          }
          renderItem={({ item, index }) => (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onClose()
                onJump({ entryKey: item.entryKey, invertedIndex: item.invertedIndex })
              }}
              style={({ pressed }) => [s.row, pressed && s.pressed]}
            >
              <View style={s.badge}>
                <NativeIcon
                  name={item.kind === 'user' ? 'user-outline' : item.kind === 'assistant' ? 'sparkle' : 'code-outline'}
                  size={14}
                  color={item.kind === 'user' ? theme.colors.accent : theme.colors.inkMuted}
                />
              </View>
              <View style={s.rowBody}>
                <Text numberOfLines={2} style={s.preview}>
                  {searching ? item.preview : `#${index + 1}  ${item.preview}`}
                </Text>
              </View>
              <NativeIcon name="chevron-right-outline" size={15} color={theme.colors.inkFaint} />
            </Pressable>
          )}
        />
      </View>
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
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    title: { color: theme.colors.ink, fontSize: 16, fontWeight: '600', lineHeight: 22 },
    closeBtn: { alignItems: 'center', height: 32, justifyContent: 'center', width: 32 },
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
    clearBtn: { alignItems: 'center', height: 24, justifyContent: 'center', width: 24 },
    sectionHead: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingTop: 14,
      paddingBottom: 6,
    },
    sectionTitle: { color: theme.colors.inkTertiary, fontSize: 12, fontWeight: '600', lineHeight: 16 },
    sectionCount: { color: theme.colors.inkTertiary, fontSize: 12, lineHeight: 16 },
    list: { paddingHorizontal: 16, paddingBottom: 24 },
    row: {
      alignItems: 'center',
      borderBottomColor: theme.colors.borderHairline,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      gap: 10,
      minHeight: 52,
      paddingVertical: 10,
    },
    badge: {
      alignItems: 'center',
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: 14,
      height: 28,
      justifyContent: 'center',
      width: 28,
    },
    rowBody: { flex: 1, minWidth: 0 },
    preview: { color: theme.colors.ink, fontSize: 14, lineHeight: 20 },
    empty: { alignItems: 'center', paddingTop: 48 },
    emptyText: { color: theme.colors.inkMuted, fontSize: 13, lineHeight: 20 },
    pressed: { opacity: 0.6 },
  })
