import { tapFeedback } from '@/components/haptics'
import { t as message } from '@/locale'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import { useEffect, useState } from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

type Props = {
  open: boolean
  submitting: boolean
  onCancel: () => void
  onSubmit: (path: string) => void
}

/**
 * Bottom sheet for registering a desktop folder path as a workspace when the
 * Mobile Gateway permits full-access operations.
 *
 * @param props - Visibility, submission state, and cancel/submit callbacks.
 * @returns Sheet modal, or `null` while closed.
 */
export function AddWorkspaceSheet({ open, submitting, onCancel, onSubmit }: Props): React.JSX.Element | null {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const insets = useSafeAreaInsets()
  const [path, setPath] = useState('')
  useEffect(() => {
    if (open) setPath('')
  }, [open])
  if (!open) return null
  const trimmed = path.trim()
  const confirmDisabled = submitting || trimmed.length === 0
  return (
    <Modal animationType="fade" onRequestClose={onCancel} statusBarTranslucent transparent visible={open}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={s.root}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={message('common.cancel')}
          disabled={submitting}
          onPress={onCancel}
          style={s.backdrop}
        />
        <View style={[s.card, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <Text accessibilityRole="header" style={s.title}>
            {message('drawer.addWorkspaceTitle')}
          </Text>
          <Text style={s.body}>{message('drawer.addWorkspaceBody')}</Text>
          <TextInput
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            editable={!submitting}
            placeholder={message('drawer.addWorkspacePlaceholder')}
            placeholderTextColor={theme.colors.inkFaint}
            returnKeyType="done"
            selectionColor={theme.colors.accent}
            style={s.input}
            value={path}
            onChangeText={setPath}
            onSubmitEditing={() => {
              if (!confirmDisabled) {
                tapFeedback()
                onSubmit(trimmed)
              }
            }}
          />
          <View style={s.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={message('common.cancel')}
              android_ripple={{ borderless: false }}
              disabled={submitting}
              onPress={onCancel}
              style={({ pressed }) => [s.cancel, pressed && s.pressed]}
            >
              <Text style={s.cancelText}>{message('common.cancel')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={message('drawer.addWorkspaceConfirm')}
              accessibilityState={{ busy: submitting, disabled: confirmDisabled }}
              android_ripple={{ borderless: false }}
              disabled={confirmDisabled}
              onPress={() => {
                tapFeedback()
                onSubmit(trimmed)
              }}
              style={({ pressed }) => [s.confirm, confirmDisabled && s.confirmDisabled, pressed && s.pressed]}
            >
              {submitting ? (
                <ActivityIndicator color={theme.colors.onAccent} size="small" />
              ) : (
                <Text style={s.confirmText}>{message('drawer.addWorkspaceConfirm')}</Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const makeStyles = (theme: AppTheme) =>
  StyleSheet.create({
    root: { flex: 1, justifyContent: 'flex-end' },
    backdrop: { ...StyleSheet.absoluteFill, backgroundColor: theme.colors.scrim },
    card: {
      backgroundColor: theme.colors.surfaceRaised,
      borderTopLeftRadius: theme.radius.xl,
      borderTopRightRadius: theme.radius.xl,
      gap: 12,
      paddingHorizontal: 20,
      paddingTop: 20,
    },
    title: { color: theme.colors.ink, fontSize: 16, lineHeight: 24, fontWeight: '600' },
    body: { color: theme.colors.inkMuted, fontSize: 14, lineHeight: 22 },
    input: {
      backgroundColor: theme.colors.surface,
      borderColor: theme.colors.border,
      borderRadius: theme.radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      color: theme.colors.ink,
      fontSize: 14,
      lineHeight: 22,
      minHeight: theme.touch.minTarget,
      paddingHorizontal: 14,
      paddingVertical: 7,
    },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'flex-end', marginTop: 4 },
    cancel: {
      alignItems: 'center',
      borderColor: theme.colors.border,
      borderRadius: theme.radius.pill,
      borderWidth: StyleSheet.hairlineWidth,
      justifyContent: 'center',
      minHeight: 44,
      paddingHorizontal: 18,
    },
    cancelText: { color: theme.colors.ink, fontSize: 14, lineHeight: 20, fontWeight: '500' },
    confirm: {
      alignItems: 'center',
      backgroundColor: theme.colors.accent,
      borderRadius: theme.radius.pill,
      justifyContent: 'center',
      minHeight: 44,
      minWidth: 76,
      paddingHorizontal: 18,
    },
    confirmDisabled: { opacity: 0.45 },
    confirmText: { color: theme.colors.onAccent, fontSize: 14, lineHeight: 20, fontWeight: '600' },
    pressed: { opacity: 0.7 },
  })
