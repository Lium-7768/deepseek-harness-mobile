import { type MobileApi } from '@/api/mobile-api'
import { tapFeedback } from '@/components/haptics'
import { NativeAnchoredPanel } from '@/components/native-anchored-panel'
import { NativeDeliverablePreviewSheet } from '@/components/native-deliverable-preview-sheet'
import { NativeIcon } from '@/components/native-icon'
import { format, t as message } from '@/locale'
import { showSnackbar } from '@/state/snackbar'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import * as Clipboard from 'expo-clipboard'
import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'

export function NativeDeliverablesRow({
  api,
  files,
  sessionId,
}: {
  api?: MobileApi
  files: readonly { path: string; description?: string }[]
  sessionId?: string
}): React.JSX.Element | null {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const [open, setOpen] = useState(false)
  const [previewFile, setPreviewFile] = useState<{ path: string; description?: string } | undefined>(undefined)
  if (files.length === 0) return null
  const canPreview = api !== undefined && sessionId !== undefined
  const copy = (path: string): void => {
    void Clipboard.setStringAsync(path)
      .then(() => {
        tapFeedback()
        showSnackbar(message('copy.pathCopied'))
      })
      .catch(() => undefined)
  }
  return (
    <>
      <Pressable
        android_ripple={{ borderless: false }}
        accessibilityLabel={format('conversation.deliverables', { count: files.length })}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((current) => !current)}
        style={({ pressed }) => [s.row, pressed && s.pressed]}
      >
        <NativeIcon name="deliver-doc" size={15} color={theme.colors.inkMuted} />
        <Text style={s.label}>{format('conversation.deliverables', { count: files.length })}</Text>
        <NativeIcon name="chevron-right-outline" size={15} color={theme.colors.inkTertiary} />
      </Pressable>
      <NativeAnchoredPanel onClose={() => setOpen(false)} open={open}>
        <ScrollView contentContainerStyle={s.sheet}>
          {files.map((file) => {
            const slash = Math.max(file.path.lastIndexOf('/'), file.path.lastIndexOf('\\'))
            const fileName = slash >= 0 ? file.path.slice(slash + 1) : file.path
            const dirPath = slash > 0 ? file.path.slice(0, slash) : undefined
            return (
              <View key={file.path} style={s.file}>
                <Pressable
                  android_ripple={{ borderless: false }}
                  accessibilityLabel={
                    canPreview
                      ? format('conversation.previewDeliverable', { path: file.path })
                      : format('conversation.copyDeliverable', { path: file.path })
                  }
                  accessibilityRole="button"
                  onLongPress={() => copy(file.path)}
                  onPress={() => {
                    if (canPreview) {
                      setOpen(false)
                      setPreviewFile(file)
                    } else {
                      copy(file.path)
                    }
                  }}
                  style={({ pressed }) => [s.fileMain, pressed && s.pressed]}
                >
                  <View style={s.fileCopy}>
                    <Text numberOfLines={1} style={s.path}>
                      {fileName}
                    </Text>
                    {dirPath === undefined ? null : (
                      <Text numberOfLines={1} style={s.dirPath}>
                        {dirPath}
                      </Text>
                    )}
                    {file.description === undefined ? null : (
                      <Text numberOfLines={2} style={s.description}>
                        {file.description}
                      </Text>
                    )}
                  </View>
                </Pressable>
                <Pressable
                  accessibilityLabel={format('conversation.copyDeliverable', { path: file.path })}
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => copy(file.path)}
                  style={({ pressed }) => [s.copyBtn, pressed && s.pressed]}
                >
                  <NativeIcon name="copy-outline" size={15} color={theme.colors.inkTertiary} />
                </Pressable>
              </View>
            )
          })}
        </ScrollView>
      </NativeAnchoredPanel>
      {canPreview ? (
        <NativeDeliverablePreviewSheet
          api={api}
          file={previewFile}
          onClose={() => setPreviewFile(undefined)}
          sessionId={sessionId}
        />
      ) : null}
    </>
  )
}

const makeStyles = (theme: AppTheme) =>
  StyleSheet.create({
    row: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 7,
      minHeight: 32,
      paddingHorizontal: theme.spacing.lg,
      paddingVertical: 4,
    },
    label: { color: theme.colors.inkMuted, flex: 1, fontSize: 13, lineHeight: 20 },
    sheet: { gap: 2, paddingBottom: 8, paddingHorizontal: 4, paddingTop: 4 },
    file: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 6,
      minHeight: 44,
      paddingLeft: 12,
      paddingRight: 6,
    },
    fileMain: { flex: 1, paddingVertical: 8 },
    fileCopy: { flex: 1, gap: 2, minWidth: 0 },
    copyBtn: { alignItems: 'center', height: 34, justifyContent: 'center', width: 34 },
    path: { color: theme.colors.ink, fontSize: 14, lineHeight: 20 },
    dirPath: { color: theme.colors.inkTertiary, fontSize: 12, lineHeight: 16 },
    description: { color: theme.colors.inkMuted, fontSize: 12, lineHeight: 18 },
    pressed: { opacity: 0.62 },
  })
