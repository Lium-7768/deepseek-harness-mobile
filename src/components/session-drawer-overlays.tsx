import { AddWorkspaceSheet } from '@/components/add-workspace-sheet'
import { ChoiceSheet } from '@/components/settings/settings-shared'
import { ConfirmSheet } from '@/components/confirm-sheet'
import { warnFeedback } from '@/components/haptics'
import { NativeIcon } from '@/components/native-icon'
import { makeSessionDrawerStyles } from '@/components/session-drawer-styles'
import { format, t as message } from '@/locale'
import { profileIdOf, type SavedDesktopProfile } from '@/state/connection-profiles'
import { showSnackbar } from '@/state/snackbar'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import type { MobileConnection, SessionSummary } from '@/types/mobile'
import { Pressable, Text } from 'react-native'

export type DrawerConfirmState =
  | { kind: 'archive'; session: SessionSummary; activity?: readonly string[] }
  | { kind: 'deleteWorkspace'; title: string; workspaceId: string }
  | undefined

export function SessionDrawerOverlays({
  addWorkspaceOpen,
  addingWorkspace,
  confirm,
  connection,
  hostPickerOpen,
  onAddWorkspace,
  onArchiveSession,
  onCloseAddWorkspace,
  onCloseConfirm,
  onCloseHostPicker,
  onDeleteWorkspace,
  onSwitchProfile,
  profiles,
}: {
  readonly addWorkspaceOpen: boolean
  readonly addingWorkspace: boolean
  readonly confirm: DrawerConfirmState
  readonly connection: MobileConnection | undefined
  readonly hostPickerOpen: boolean
  readonly onAddWorkspace: (path: string) => void
  readonly onArchiveSession: (sessionId: string, force: boolean) => void
  readonly onCloseAddWorkspace: () => void
  readonly onCloseConfirm: () => void
  readonly onCloseHostPicker: () => void
  readonly onDeleteWorkspace: (workspaceId: string) => void
  readonly onSwitchProfile: (profileId: string) => Promise<void>
  readonly profiles: readonly SavedDesktopProfile[]
}): React.JSX.Element {
  return (
    <>
      <AddWorkspaceSheet
        open={addWorkspaceOpen}
        submitting={addingWorkspace}
        onCancel={onCloseAddWorkspace}
        onSubmit={onAddWorkspace}
      />
      <ConfirmSheet
        open={confirm !== undefined}
        title={
          confirm?.kind === 'archive'
            ? message(confirm.activity === undefined ? 'drawer.archiveSession' : 'drawer.archiveStopTitle')
            : message('drawer.removeWorkspace')
        }
        body={
          confirm?.kind === 'archive'
            ? [
                format(confirm.activity === undefined ? 'drawer.archiveSessionBody' : 'drawer.archiveStopBody', {
                  title:
                    typeof confirm.session.title === 'string' && confirm.session.title.trim()
                      ? confirm.session.title
                      : message('drawer.newSession'),
                }),
                ...(confirm.activity === undefined ? [] : ['', ...confirm.activity.map((line) => `· ${line}`)]),
              ].join('\n')
            : confirm?.kind === 'deleteWorkspace'
              ? format('drawer.removeWorkspaceBody', { title: confirm.title })
              : ''
        }
        confirmLabel={
          confirm?.kind === 'archive'
            ? message(confirm.activity === undefined ? 'drawer.archive' : 'drawer.archiveStopAction')
            : message('drawer.remove')
        }
        onCancel={onCloseConfirm}
        onConfirm={() => {
          const pending = confirm
          onCloseConfirm()
          if (pending?.kind === 'archive') {
            warnFeedback()
            onArchiveSession(pending.session.sessionId, pending.activity !== undefined)
          } else if (pending?.kind === 'deleteWorkspace') {
            onDeleteWorkspace(pending.workspaceId)
          }
        }}
      />
      <ChoiceSheet
        onClose={onCloseHostPicker}
        picker={
          hostPickerOpen
            ? {
                title: message('drawer.switchDesktopHost'),
                value: connection !== undefined ? profileIdOf(connection) : undefined,
                options: profiles.map((p) => ({
                  description: p.connection.gatewayUrl,
                  label: p.label,
                  value: p.id,
                })),
                onSelect: (profileId: string) => {
                  const target = profiles.find((p) => p.id === profileId)
                  void onSwitchProfile(profileId).then(() => {
                    if (target) showSnackbar(format('settings.savedProfileSwitched', { name: target.label }))
                  })
                },
              }
            : undefined
        }
      />
    </>
  )
}

export function DrawerNavChip({
  active = false,
  icon,
  label,
  onPress,
}: {
  active?: boolean
  icon: 'plugin-pinwheel-outline' | 'clock-outline' | 'settings-outline'
  label: string
  onPress: () => void
}): React.JSX.Element {
  const theme = useAppTheme()
  const styles = useThemedStyles(makeSessionDrawerStyles)
  return (
    <Pressable
      android_ripple={{ borderless: false }}
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [styles.navChip, active && styles.selected, pressed && styles.pressed]}
    >
      <NativeIcon name={icon} size={16} color={theme.colors.ink} />
      <Text numberOfLines={1} style={styles.navChipLabel}>
        {label}
      </Text>
    </Pressable>
  )
}
