import { tapFeedback } from '@/components/haptics'
import { NativeIcon } from '@/components/native-icon'
import { t as message } from '@/locale'
import {
  builtinQuickPrompts,
  useQuickPromptsStore,
  wrapTextAsCodeBlock,
  type QuickPromptItem,
} from '@/state/quick-prompts'
import { showSnackbar } from '@/state/snackbar'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import { useEffect, useMemo, useState } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'

export function NativeComposerAssistBar({
  disabled,
  focused,
  hasText,
  onInsertText,
  onPasteImage,
}: {
  readonly disabled: boolean
  readonly focused: boolean
  readonly hasText: boolean
  readonly onInsertText: (snippet: string) => void
  readonly onPasteImage: () => Promise<void>
}): React.JSX.Element | null {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const customItems = useQuickPromptsStore((state) => state.customItems)
  const hydrate = useQuickPromptsStore((state) => state.hydrate)
  const addPrompt = useQuickPromptsStore((state) => state.addPrompt)
  const removePrompt = useQuickPromptsStore((state) => state.removePrompt)

  const [hasClipImage, setHasClipImage] = useState(false)
  const [hasClipText, setHasClipText] = useState(false)
  const [editorOpen, setEditorOpen] = useState(false)
  const [draftLabel, setDraftLabel] = useState('')
  const [draftBody, setDraftBody] = useState('')

  useEffect(() => {
    void hydrate()
  }, [hydrate])

  useEffect(() => {
    if (!focused || disabled) return
    let active = true
    void import('expo-clipboard')
      .then((clip) => Promise.all([clip.hasImageAsync().catch(() => false), clip.hasStringAsync().catch(() => false)]))
      .then(([img, str]) => {
        if (!active) return
        setHasClipImage(img)
        setHasClipText(str)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [disabled, focused])

  const allPrompts = useMemo<QuickPromptItem[]>(() => [...customItems, ...builtinQuickPrompts()], [customItems])

  const visible = focused && !hasText && !disabled
  if (!visible && !editorOpen) return null

  const handlePasteCodeBlock = async (): Promise<void> => {
    try {
      const clip = await import('expo-clipboard')
      const raw = await clip.getStringAsync()
      const block = wrapTextAsCodeBlock(raw)
      if (block === '') {
        showSnackbar(message('composer.clipboardEmptyToast'))
        return
      }
      tapFeedback()
      onInsertText(block)
    } catch {
      showSnackbar(message('composer.clipboardEmptyToast'))
    }
  }

  const handleSaveCustomPrompt = async (): Promise<void> => {
    if (draftLabel.trim() === '' || draftBody.trim() === '') return
    await addPrompt(draftLabel, draftBody)
    tapFeedback()
    setDraftLabel('')
    setDraftBody('')
    setEditorOpen(false)
  }

  return (
    <>
      {visible ? (
        <ScrollView
          contentContainerStyle={s.strip}
          horizontal
          keyboardShouldPersistTaps="always"
          showsHorizontalScrollIndicator={false}
        >
          {hasClipImage ? (
            <Pressable
              accessibilityLabel={message('composer.pasteClipboardImageChip')}
              accessibilityRole="button"
              onPress={() => {
                tapFeedback()
                void onPasteImage()
              }}
              style={({ pressed }) => [s.accentChip, pressed && s.pressed]}
            >
              <NativeIcon name="paperclip-outline" size={12} color={theme.colors.accentText} />
              <Text style={s.accentChipText}>{message('composer.pasteClipboardImageChip')}</Text>
            </Pressable>
          ) : null}
          {hasClipText ? (
            <Pressable
              accessibilityLabel={message('composer.pasteClipboardCodeChip')}
              accessibilityRole="button"
              onPress={() => void handlePasteCodeBlock()}
              style={({ pressed }) => [s.accentChip, pressed && s.pressed]}
            >
              <NativeIcon name="code-outline" size={12} color={theme.colors.accentText} />
              <Text style={s.accentChipText}>{message('composer.pasteClipboardCodeChip')}</Text>
            </Pressable>
          ) : null}
          {allPrompts.map((item) => (
            <Pressable
              accessibilityLabel={item.label}
              accessibilityRole="button"
              key={item.id}
              onLongPress={
                item.builtin
                  ? undefined
                  : () => {
                      tapFeedback()
                      void removePrompt(item.id)
                      showSnackbar(message('composer.quickPromptDeletedToast'))
                    }
              }
              onPress={() => {
                tapFeedback()
                onInsertText(item.body)
              }}
              style={({ pressed }) => [s.chip, !item.builtin && s.customChip, pressed && s.pressed]}
            >
              <Text numberOfLines={1} style={s.chipText}>
                {item.label}
              </Text>
            </Pressable>
          ))}
          <Pressable
            accessibilityLabel={message('composer.quickPromptAdd')}
            accessibilityRole="button"
            onPress={() => {
              tapFeedback()
              setEditorOpen(true)
            }}
            style={({ pressed }) => [s.addChip, pressed && s.pressed]}
          >
            <NativeIcon name="plus-outline" size={12} color={theme.colors.inkMuted} />
            <Text style={s.addChipText}>{message('composer.quickPromptAdd')}</Text>
          </Pressable>
        </ScrollView>
      ) : null}
      {editorOpen ? (
        <Modal animationType="fade" onRequestClose={() => setEditorOpen(false)} transparent visible={editorOpen}>
          <View style={s.backdrop}>
            <View style={s.dialog}>
              <Text style={s.dialogTitle}>{message('composer.quickPromptAddTitle')}</Text>
              <TextInput
                accessibilityLabel={message('composer.quickPromptLabelInput')}
                maxLength={24}
                onChangeText={setDraftLabel}
                placeholder={message('composer.quickPromptLabelInput')}
                placeholderTextColor={theme.colors.inkFaint}
                style={s.dialogInput}
                value={draftLabel}
              />
              <TextInput
                accessibilityLabel={message('composer.quickPromptBodyInput')}
                multiline
                onChangeText={setDraftBody}
                placeholder={message('composer.quickPromptBodyInput')}
                placeholderTextColor={theme.colors.inkFaint}
                style={[s.dialogInput, s.dialogBodyInput]}
                textAlignVertical="top"
                value={draftBody}
              />
              <View style={s.dialogActions}>
                <Pressable
                  accessibilityLabel={message('common.cancel')}
                  accessibilityRole="button"
                  onPress={() => setEditorOpen(false)}
                  style={({ pressed }) => [s.dialogBtn, pressed && s.pressed]}
                >
                  <Text style={s.dialogCancelText}>{message('common.cancel')}</Text>
                </Pressable>
                <Pressable
                  accessibilityLabel={message('composer.quickPromptSave')}
                  accessibilityRole="button"
                  disabled={draftLabel.trim() === '' || draftBody.trim() === ''}
                  onPress={() => void handleSaveCustomPrompt()}
                  style={({ pressed }) => [
                    s.dialogBtn,
                    s.dialogPrimaryBtn,
                    (draftLabel.trim() === '' || draftBody.trim() === '') && s.disabled,
                    pressed && s.pressed,
                  ]}
                >
                  <Text style={s.dialogPrimaryText}>{message('composer.quickPromptSave')}</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  )
}

const makeStyles = (theme: AppTheme) =>
  StyleSheet.create({
    strip: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 6,
      paddingBottom: 6,
      paddingHorizontal: 2,
    },
    accentChip: {
      alignItems: 'center',
      backgroundColor: theme.colors.accentSoft,
      borderColor: theme.colors.borderHairline,
      borderRadius: theme.radius.pill,
      borderWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    accentChipText: { color: theme.colors.accentText, fontSize: 12, fontWeight: '600', lineHeight: 16 },
    chip: {
      alignItems: 'center',
      backgroundColor: theme.colors.surface,
      borderColor: theme.colors.border,
      borderRadius: theme.radius.pill,
      borderWidth: StyleSheet.hairlineWidth,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    customChip: { borderColor: theme.colors.accent },
    chipText: { color: theme.colors.ink, fontSize: 12, lineHeight: 16 },
    addChip: {
      alignItems: 'center',
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: theme.radius.pill,
      flexDirection: 'row',
      gap: 3,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    addChipText: { color: theme.colors.inkMuted, fontSize: 12, lineHeight: 16 },
    backdrop: {
      alignItems: 'center',
      backgroundColor: theme.colors.overlayBusy,
      flex: 1,
      justifyContent: 'center',
      padding: 20,
    },
    dialog: {
      backgroundColor: theme.colors.surfaceRaised,
      borderColor: theme.colors.border,
      borderRadius: theme.radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      gap: 12,
      maxWidth: 400,
      padding: 16,
      width: '100%',
    },
    dialogTitle: { color: theme.colors.ink, fontSize: 16, fontWeight: '600', lineHeight: 22 },
    dialogInput: {
      backgroundColor: theme.colors.surfaceMuted,
      borderColor: theme.colors.border,
      borderRadius: theme.radius.control,
      borderWidth: StyleSheet.hairlineWidth,
      color: theme.colors.ink,
      fontSize: 14,
      lineHeight: 20,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    dialogBodyInput: { minHeight: 88 },
    dialogActions: { flexDirection: 'row', gap: 8, justifyContent: 'flex-end', paddingTop: 4 },
    dialogBtn: {
      alignItems: 'center',
      borderRadius: theme.radius.control,
      justifyContent: 'center',
      minHeight: 36,
      paddingHorizontal: 14,
    },
    dialogPrimaryBtn: { backgroundColor: theme.colors.brand },
    dialogCancelText: { color: theme.colors.inkMuted, fontSize: 14, lineHeight: 20 },
    dialogPrimaryText: { color: theme.colors.onBrand, fontSize: 14, fontWeight: '600', lineHeight: 20 },
    disabled: { opacity: 0.45 },
    pressed: { opacity: 0.68 },
  })
