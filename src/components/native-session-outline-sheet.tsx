import { NativeIcon } from '@/components/native-icon'
import {
  buildFileChangesOutline,
  buildIssuesOutline,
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
import { useSafeAreaInsets } from 'react-native-safe-area-context'

export type SessionOutlineTab = 'prompts' | 'files' | 'issues'

export function NativeSessionOutlineSheet({
  invertedEntries,
  onClose,
  onJump,
  onOpenFile,
  open,
}: {
  invertedEntries: readonly TranscriptListEntry[]
  onClose: () => void
  onJump: (target: { entryKey: string; invertedIndex: number }) => void
  onOpenFile?: ((path: string) => void) | undefined
  open: boolean
}): React.JSX.Element | null {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const insets = useSafeAreaInsets()
  const [query, setQuery] = useState('')
  const [activeTab, setActiveTab] = useState<SessionOutlineTab>('prompts')

  const prompts = useMemo(() => (open ? buildPromptOutline(invertedEntries) : []), [invertedEntries, open])
  const files = useMemo(() => (open ? buildFileChangesOutline(invertedEntries) : []), [invertedEntries, open])
  const issues = useMemo(() => (open ? buildIssuesOutline(invertedEntries) : []), [invertedEntries, open])
  const searchMatches = useMemo(
    () => (open && query.trim() !== '' ? searchTranscriptEntries(invertedEntries, query) : []),
    [invertedEntries, open, query],
  )

  if (!open) return null
  const searching = query.trim().length > 0
  const tabItems: TranscriptOutlineItem[] = activeTab === 'files' ? files : activeTab === 'issues' ? issues : prompts
  const items: TranscriptOutlineItem[] = searching ? searchMatches : tabItems

  const emptyMessage = searching
    ? message('conversation.outlineEmptyMatches')
    : activeTab === 'files'
      ? message('conversation.outlineEmptyFiles')
      : activeTab === 'issues'
        ? message('conversation.outlineEmptyIssues')
        : message('conversation.outlineEmptyPrompts')

  const tabs: readonly { readonly id: SessionOutlineTab; readonly label: string; readonly count: number }[] = [
    { id: 'prompts', label: message('conversation.outlinePromptsTab'), count: prompts.length },
    { id: 'files', label: message('conversation.outlineFilesTab'), count: files.length },
    { id: 'issues', label: message('conversation.outlineIssuesTab'), count: issues.length },
  ]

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
        {searching ? (
          <View style={s.sectionHead}>
            <Text style={s.sectionTitle}>{message('conversation.outlineMatchesTab')}</Text>
            <Text style={s.sectionCount}>{items.length}</Text>
          </View>
        ) : (
          <View style={s.tabsRow}>
            {tabs.map((tab) => {
              const selected = activeTab === tab.id
              return (
                <Pressable
                  key={tab.id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  onPress={() => setActiveTab(tab.id)}
                  style={({ pressed }) => [s.tabPill, selected && s.tabPillActive, pressed && s.pressed]}
                >
                  <Text style={[s.tabText, selected && s.tabTextActive]}>{`${tab.label} (${String(tab.count)})`}</Text>
                </Pressable>
              )
            })}
          </View>
        )}
        <FlashList
          getItemType={(item) => item.kind}
          contentContainerStyle={[s.list, { paddingBottom: Math.max(24, insets.bottom + 12) }]}
          data={items}
          keyboardShouldPersistTaps="handled"
          keyExtractor={(item, idx) => `${item.entryKey}:${item.kind}:${idx}`}
          ListEmptyComponent={
            <View style={s.empty}>
              <Text style={s.emptyText}>{emptyMessage}</Text>
            </View>
          }
          renderItem={({ item, index }) => {
            const iconName =
              item.kind === 'user'
                ? 'user-outline'
                : item.kind === 'assistant'
                  ? 'sparkle'
                  : item.kind === 'file'
                    ? 'deliver-doc'
                    : item.kind === 'issue'
                      ? 'warning-outline'
                      : 'code-outline'
            const iconColor =
              item.kind === 'user'
                ? theme.colors.accent
                : item.kind === 'issue'
                  ? theme.colors.danger
                  : theme.colors.inkMuted
            return (
              <View style={s.rowWrap}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    onClose()
                    onJump({ entryKey: item.entryKey, invertedIndex: item.invertedIndex })
                  }}
                  style={({ pressed }) => [s.rowMain, pressed && s.pressed]}
                >
                  <View style={[s.badge, item.kind === 'issue' && s.badgeDanger]}>
                    <NativeIcon name={iconName} size={14} color={iconColor} />
                  </View>
                  <View style={s.rowBody}>
                    <Text numberOfLines={2} style={s.preview}>
                      {!searching && activeTab === 'prompts' ? `#${index + 1}  ${item.preview}` : item.preview}
                    </Text>
                    {item.subtitle ? (
                      <Text numberOfLines={1} style={s.subtitle}>
                        {item.subtitle}
                      </Text>
                    ) : null}
                  </View>
                  <NativeIcon name="chevron-right-outline" size={15} color={theme.colors.inkFaint} />
                </Pressable>
                {item.filePath !== undefined && onOpenFile !== undefined ? (
                  <Pressable
                    accessibilityLabel={message('conversation.outlinePreviewFile')}
                    accessibilityRole="button"
                    hitSlop={6}
                    onPress={() => {
                      const targetPath = item.filePath
                      if (!targetPath) return
                      onClose()
                      onOpenFile(targetPath)
                    }}
                    style={({ pressed }) => [s.fileOpenBtn, pressed && s.pressed]}
                  >
                    <NativeIcon color={theme.colors.accentText} name="deliver-doc" size={14} />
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
    clearBtn: { alignItems: 'center', height: 24, justifyContent: 'center', width: 24 },
    tabsRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 8,
      paddingBottom: 6,
      paddingHorizontal: 16,
      paddingTop: 12,
    },
    tabPill: {
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: theme.radius.pill,
      paddingHorizontal: 11,
      paddingVertical: 6,
    },
    tabPillActive: { backgroundColor: theme.colors.accentSoft },
    tabText: { color: theme.colors.inkMuted, fontSize: 12, fontWeight: '500', lineHeight: 16 },
    tabTextActive: { color: theme.colors.accentText, fontWeight: '600' },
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
    rowWrap: {
      alignItems: 'center',
      borderBottomColor: theme.colors.borderHairline,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      gap: 8,
      minHeight: 54,
    },
    rowMain: {
      alignItems: 'center',
      flex: 1,
      flexDirection: 'row',
      gap: 10,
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
    badgeDanger: { backgroundColor: theme.colors.dangerSoft },
    rowBody: { flex: 1, gap: 2, minWidth: 0 },
    preview: { color: theme.colors.ink, fontSize: 14, lineHeight: 20 },
    subtitle: { color: theme.colors.inkTertiary, fontSize: 11, lineHeight: 15 },
    fileOpenBtn: {
      alignItems: 'center',
      backgroundColor: theme.colors.accentSoft,
      borderRadius: theme.radius.pill,
      height: 30,
      justifyContent: 'center',
      width: 30,
    },
    empty: { alignItems: 'center', paddingTop: 48 },
    emptyText: { color: theme.colors.inkMuted, fontSize: 13, lineHeight: 20 },
    pressed: { opacity: 0.6 },
  })
