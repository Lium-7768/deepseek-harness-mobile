import { tapFeedback } from '@/components/haptics'
import { NativeIcon, type NativeIconName } from '@/components/native-icon'
import { t as message } from '@/locale'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import { MONOSPACE_FONT } from '@/theme/platform'
import { Pressable, StyleSheet, Text, View } from 'react-native'

export function formatWorkspaceFolderSummary(workspaceDir?: string):
  | {
      readonly name: string
      readonly path: string
    }
  | undefined {
  const trimmed = workspaceDir?.trim()
  if (!trimmed) return undefined
  const clean = trimmed.replace(/[\\/]+$/, '')
  const slash = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'))
  const name = slash >= 0 ? clean.slice(slash + 1) : clean
  return { name: name || clean, path: clean }
}

export function NativeSessionStarterCard({
  onBrowseFiles,
  onInsertMention,
  onInsertSlash,
  onSetGoal,
  workspaceDir,
}: {
  readonly onBrowseFiles?: () => void
  readonly onInsertMention: () => void
  readonly onInsertSlash: () => void
  readonly onSetGoal: () => void
  readonly workspaceDir?: string
}): React.JSX.Element {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const workspace = formatWorkspaceFolderSummary(workspaceDir)

  const actions: readonly {
    readonly icon: NativeIconName
    readonly id: string
    readonly label: string
    readonly onPress: () => void
  }[] = [
    ...(onBrowseFiles !== undefined
      ? [
          {
            id: 'files',
            icon: 'folder-open-outline' as const,
            label: message('conversation.starterBrowseFiles'),
            onPress: onBrowseFiles,
          },
        ]
      : []),
    {
      id: 'mention',
      icon: 'link-outline',
      label: message('conversation.starterCiteFile'),
      onPress: onInsertMention,
    },
    {
      id: 'slash',
      icon: 'skill-outline',
      label: message('conversation.starterSlashCommand'),
      onPress: onInsertSlash,
    },
    {
      id: 'goal',
      icon: 'goal-outline',
      label: message('conversation.starterSetGoal'),
      onPress: onSetGoal,
    },
  ]

  return (
    <View style={s.outer}>
      <View style={s.card}>
        {workspace !== undefined ? (
          <View style={s.workspaceChip}>
            <NativeIcon color={theme.colors.accentText} name="folder-open-outline" size={13} />
            <Text numberOfLines={1} style={s.workspaceName}>
              {workspace.name}
            </Text>
            <Text ellipsizeMode="middle" numberOfLines={1} style={s.workspacePath}>
              {workspace.path}
            </Text>
          </View>
        ) : null}
        <Text style={s.title}>{message('conversation.starterTitle')}</Text>
        <Text style={s.subtitle}>{message('conversation.starterSubtitle')}</Text>
        <View style={s.pillGrid}>
          {actions.map((item) => (
            <Pressable
              key={item.id}
              accessibilityLabel={item.label}
              accessibilityRole="button"
              onPress={() => {
                tapFeedback()
                item.onPress()
              }}
              style={({ pressed }) => [s.pill, pressed && s.pressed]}
            >
              <NativeIcon color={theme.colors.inkMuted} name={item.icon} size={15} />
              <Text numberOfLines={1} style={s.pillLabel}>
                {item.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  )
}

const makeStyles = (theme: AppTheme) =>
  StyleSheet.create({
    outer: {
      alignItems: 'center',
      flex: 1,
      justifyContent: 'center',
      paddingHorizontal: 20,
      paddingVertical: 24,
    },
    card: {
      backgroundColor: theme.colors.surfaceRaised,
      borderColor: theme.colors.borderHairline,
      borderRadius: theme.radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      gap: 10,
      maxWidth: 460,
      padding: 18,
      width: '100%',
    },
    workspaceChip: {
      alignItems: 'center',
      alignSelf: 'flex-start',
      backgroundColor: theme.colors.accentSoft,
      borderRadius: theme.radius.pill,
      flexDirection: 'row',
      gap: 6,
      maxWidth: '100%',
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    workspaceName: { color: theme.colors.accentText, fontSize: 12, fontWeight: '600', lineHeight: 16 },
    workspacePath: {
      color: theme.colors.inkTertiary,
      flexShrink: 1,
      fontFamily: MONOSPACE_FONT,
      fontSize: 11,
      lineHeight: 15,
    },
    title: { color: theme.colors.ink, fontSize: 16, fontWeight: '600', lineHeight: 22 },
    subtitle: { color: theme.colors.inkMuted, fontSize: 13, lineHeight: 20 },
    pillGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
    pill: {
      alignItems: 'center',
      backgroundColor: theme.colors.surfaceMuted,
      borderColor: theme.colors.border,
      borderRadius: theme.radius.pill,
      borderWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      gap: 6,
      minHeight: 36,
      paddingHorizontal: 12,
      paddingVertical: 7,
    },
    pillLabel: { color: theme.colors.ink, fontSize: 13, fontWeight: '500', lineHeight: 18 },
    pressed: { opacity: 0.65 },
  })
