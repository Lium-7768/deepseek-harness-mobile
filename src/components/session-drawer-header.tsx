import { DrawerSearchInput } from '@/components/drawer-search'
import type { DrawerGrouping } from '@/components/drawer-view-logic'
import { NativeBrandMark } from '@/components/native-brand-mark'
import { NativeIcon } from '@/components/native-icon'
import { DrawerNavChip } from '@/components/session-drawer-overlays'
import { makeSessionDrawerStyles } from '@/components/session-drawer-styles'
import { t as message } from '@/locale'
import type { SavedDesktopProfile } from '@/state/connection-profiles'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import type { MobileConnection } from '@/types/mobile'
import { router } from 'expo-router'
import { ActivityIndicator, Keyboard, Pressable, Text, View } from 'react-native'

export interface SessionDrawerHeaderProps {
  readonly activeProfile: SavedDesktopProfile | undefined
  readonly allowFullAccess: boolean
  readonly connection: MobileConnection | null | undefined
  readonly groupBy: DrawerGrouping
  readonly hostPickerOpen: boolean
  readonly isFetching: boolean
  readonly manualSyncing: boolean
  readonly onClearSearch: () => void
  readonly onCloseDrawer: () => void
  readonly onCreateSession: () => void
  readonly onManualSync: () => void
  readonly onOpenAddWorkspace: () => void
  readonly onOpenHostPicker: () => void
  readonly onOpenSearch: () => void
  readonly onOpenSettings: () => void
  readonly onSearchChange: (value: string) => void
  readonly onToggleOptions: () => void
  readonly optionsOpen: boolean
  readonly profileCount: number
  readonly search: string
  readonly searchOpen: boolean
}

export function SessionDrawerHeader({
  activeProfile,
  allowFullAccess,
  connection,
  groupBy,
  hostPickerOpen,
  isFetching,
  manualSyncing,
  onClearSearch,
  onCloseDrawer,
  onCreateSession,
  onManualSync,
  onOpenAddWorkspace,
  onOpenHostPicker,
  onOpenSearch,
  onOpenSettings,
  onSearchChange,
  onToggleOptions,
  optionsOpen,
  profileCount,
  search,
  searchOpen,
}: SessionDrawerHeaderProps): React.JSX.Element {
  const theme = useAppTheme()
  const styles = useThemedStyles(makeSessionDrawerStyles)
  return (
    <View style={styles.drawerHeader}>
      <View style={styles.brandRow}>
        <View style={styles.brand}>
          <NativeBrandMark size={24} />
          <Text numberOfLines={1} style={styles.brandWord}>
            deepseek
          </Text>
          <Text style={styles.brandTag}>HARNESS</Text>
        </View>
        <Pressable
          android_ripple={{ borderless: false }}
          accessibilityRole="button"
          accessibilityLabel={message('drawer.close')}
          hitSlop={8}
          onPress={onCloseDrawer}
          style={({ pressed }) => [styles.topIcon, pressed && styles.pressed]}
        >
          <NativeIcon name="close-outline" size={16} color={theme.colors.inkMuted} />
        </Pressable>
      </View>
      {profileCount > 1 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={message('drawer.switchDesktopHost')}
          accessibilityState={{ expanded: hostPickerOpen }}
          hitSlop={6}
          onPress={onOpenHostPicker}
          style={({ pressed }) => [styles.hostPickerChip, pressed && styles.pressed]}
        >
          <NativeIcon name="globe-outline" size={13} color={theme.colors.accent} />
          <Text numberOfLines={1} style={styles.hostPickerText}>
            {activeProfile?.label ?? message('drawer.switchDesktopHost')}
          </Text>
          <NativeIcon name="chevron-down-outline" size={12} color={theme.colors.inkTertiary} />
        </Pressable>
      ) : null}

      <Pressable
        android_ripple={{ borderless: false }}
        accessibilityRole="button"
        accessibilityLabel={message('drawer.newSession')}
        testID="drawer-new-session-button"
        accessibilityState={{ disabled: !connection }}
        disabled={!connection}
        hitSlop={4}
        onPress={onCreateSession}
        style={({ pressed }) => [styles.newSession, !connection && styles.disabledAction, pressed && styles.pressed]}
      >
        <NativeIcon name="new-chat-outline" size={16} color={connection ? theme.colors.ink : theme.colors.inkFaint} />
        <Text numberOfLines={1} style={connection ? styles.newSessionText : styles.newSessionTextDisabled}>
          {connection ? message('drawer.newSession') : message('drawer.connectFirst')}
        </Text>
      </Pressable>

      <View style={styles.navEntries}>
        <DrawerNavChip
          icon="plugin-pinwheel-outline"
          label={message('drawer.plugins')}
          onPress={() => {
            onCloseDrawer()
            router.push({ pathname: '/settings', params: { section: 'plugins' } })
          }}
        />
        <DrawerNavChip
          icon="clock-outline"
          label={message('drawer.automations')}
          onPress={() => {
            onCloseDrawer()
            router.push('/schedules')
          }}
        />
        <DrawerNavChip icon="settings-outline" label={message('settings.title')} onPress={onOpenSettings} />
      </View>
      <View style={styles.workspaceHeader}>
        {searchOpen ? (
          <DrawerSearchInput value={search} onChange={onSearchChange} onClose={onClearSearch} />
        ) : (
          <>
            <Text style={styles.workspaceTitle}>
              {groupBy === 'flat' ? message('drawer.sessions') : message('drawer.workspaces')}
            </Text>
            <View style={styles.workspaceActions}>
              {allowFullAccess ? (
                <Pressable
                  android_ripple={{ borderless: false }}
                  accessibilityRole="button"
                  accessibilityLabel={message('drawer.addWorkspace')}
                  hitSlop={4}
                  onPress={() => {
                    Keyboard.dismiss()
                    onOpenAddWorkspace()
                  }}
                  style={({ pressed }) => [styles.actionIcon, pressed && styles.pressed]}
                >
                  <NativeIcon name="project-add-outline" size={16} color={theme.colors.inkMuted} />
                </Pressable>
              ) : null}
              <Pressable
                android_ripple={{ borderless: false }}
                accessibilityRole="button"
                accessibilityLabel={message('drawer.searchSessions')}
                testID="drawer-search-button"
                accessibilityState={{ expanded: searchOpen }}
                hitSlop={4}
                onPress={onOpenSearch}
                style={({ pressed }) => [styles.actionIcon, pressed && styles.pressed]}
              >
                <NativeIcon name="search-outline" size={16} color={theme.colors.inkMuted} />
              </Pressable>
              <Pressable
                android_ripple={{ borderless: false }}
                accessibilityRole="button"
                accessibilityLabel={message('drawer.viewSettings')}
                testID="drawer-settings-button"
                accessibilityState={{ expanded: optionsOpen }}
                hitSlop={4}
                onPress={() => {
                  Keyboard.dismiss()
                  onToggleOptions()
                }}
                style={({ pressed }) => [styles.actionIcon, optionsOpen && styles.selected, pressed && styles.pressed]}
              >
                <NativeIcon name="sliders-two-outline" size={16} color={theme.colors.inkMuted} />
              </Pressable>
              <Pressable
                android_ripple={{ borderless: false }}
                accessibilityLabel={message('drawer.syncSessions')}
                accessibilityRole="button"
                accessibilityState={{ busy: manualSyncing || isFetching, disabled: !connection || manualSyncing }}
                disabled={!connection || manualSyncing}
                hitSlop={4}
                onPress={onManualSync}
                style={({ pressed }) => [
                  styles.actionIcon,
                  (!connection || manualSyncing) && styles.disabledAction,
                  pressed && styles.pressed,
                ]}
              >
                {manualSyncing ? (
                  <ActivityIndicator size="small" color={theme.colors.inkMuted} />
                ) : (
                  <NativeIcon
                    name="refresh-outline"
                    size={16}
                    color={connection ? theme.colors.inkMuted : theme.colors.inkFaint}
                  />
                )}
              </Pressable>
            </View>
          </>
        )}
      </View>
    </View>
  )
}
