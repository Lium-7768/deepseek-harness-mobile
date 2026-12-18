import { NativeAnchoredPanel } from '@/components/native-anchored-panel'
import { NativeIcon } from '@/components/native-icon'
import { t as message } from '@/locale'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import { Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native'

export function NativeSelectTextSheet({
  onClose,
  open,
  text,
}: {
  onClose: () => void
  open: boolean
  text: string
}): React.JSX.Element | null {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const { height } = useWindowDimensions()
  if (!open) return null
  return (
    <NativeAnchoredPanel onClose={onClose} open={open}>
      <View style={[s.sheet, { maxHeight: Math.round(height * 0.65) }]}>
        <View style={s.header}>
          <View style={s.headerCopy}>
            <Text style={s.title}>{message('conversation.selectText')}</Text>
            <Text style={s.hint}>{message('conversation.selectTextHint')}</Text>
          </View>
          <Pressable
            accessibilityLabel={message('common.close')}
            accessibilityRole="button"
            hitSlop={8}
            onPress={onClose}
            style={({ pressed }) => [s.closeBtn, pressed && s.pressed]}
          >
            <NativeIcon name="close-outline" size={18} color={theme.colors.ink} />
          </Pressable>
        </View>
        <TextInput
          editable={false}
          multiline
          scrollEnabled
          selectionColor={theme.colors.accent}
          style={[s.textInput, { maxHeight: Math.round(height * 0.45) }]}
          textAlignVertical="top"
          value={text}
        />
      </View>
    </NativeAnchoredPanel>
  )
}

const makeStyles = (theme: AppTheme) =>
  StyleSheet.create({
    sheet: { gap: 10, maxHeight: 460, padding: 14 },
    header: { alignItems: 'center', flexDirection: 'row', gap: 8 },
    headerCopy: { flex: 1, gap: 2 },
    title: { color: theme.colors.ink, fontSize: 14, fontWeight: '600', lineHeight: 20 },
    hint: { color: theme.colors.inkTertiary, fontSize: 12, lineHeight: 16 },
    closeBtn: { alignItems: 'center', height: 36, justifyContent: 'center', width: 36 },
    textInput: {
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: theme.radius.lg,
      color: theme.colors.ink,
      fontSize: 14,
      lineHeight: 22,
      maxHeight: 360,
      padding: 12,
    },
    pressed: { opacity: 0.6 },
  })
