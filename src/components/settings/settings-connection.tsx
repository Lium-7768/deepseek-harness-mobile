import { MobileApi, mobileErrorMessage } from '@/api/mobile-api'
import { ConfirmSheet } from '@/components/confirm-sheet'
import { NativeActionButton } from '@/components/native-action-button'
import { NativeIcon } from '@/components/native-icon'
import { DiagnosticsSettingsCard } from '@/components/settings/settings-diagnostics-card'
import { makeSettingsStyles } from '@/components/settings/settings-styles'
import { format, t as message } from '@/locale'
import { profileIdOf } from '@/state/connection-profiles'
import { useConnectionStore } from '@/state/connection'
import { useMobileSyncStore } from '@/state/mobile-sync'
import { showSnackbar } from '@/state/snackbar'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'

export function ConnectionSettings({
  connection,
}: {
  connection: ReturnType<typeof useConnectionStore.getState>['connection']
}): React.JSX.Element {
  const theme = useAppTheme()
  const styles = useThemedStyles(makeSettingsStyles)
  const local = useThemedStyles(makeLocalStyles)
  const profiles = useConnectionStore((state) => state.profiles)
  const switchProfile = useConnectionStore((state) => state.switchProfile)
  const removeProfile = useConnectionStore((state) => state.removeProfile)
  const forgetConnection = useConnectionStore((state) => state.forgetConnection)
  const status = useMobileSyncStore((state) => state.status)
  const connected = connection !== undefined && status === 'connected'
  const [forgetting, setForgetting] = useState(false)
  const [confirmingForget, setConfirmingForget] = useState(false)
  const [latencies, setLatencies] = useState<Record<string, number | null>>({})

  useEffect(() => {
    let cancelled = false
    for (const p of profiles) {
      const started = Date.now()
      void new MobileApi(p.connection, { timeoutMs: 4_000 })
        .runningSessions()
        .then(() => {
          if (!cancelled) setLatencies((prev) => ({ ...prev, [p.id]: Math.max(1, Date.now() - started) }))
        })
        .catch(() => {
          if (!cancelled) setLatencies((prev) => ({ ...prev, [p.id]: null }))
        })
    }
    return () => {
      cancelled = true
    }
  }, [profiles])

  const activeProfileId = connection !== undefined ? profileIdOf(connection) : undefined

  const disconnect = (): void => {
    setConfirmingForget(true)
  }
  const forget = (): void => {
    setConfirmingForget(false)
    setForgetting(true)
    void forgetConnection({ revokeRemote: true })
      .then(() => router.replace('/connect'))
      .catch((error) =>
        Alert.alert(
          message('settings.forgetFailedTitle'),
          mobileErrorMessage(error, message('settings.forgetFailedBody')),
        ),
      )
      .finally(() => setForgetting(false))
  }
  return (
    <>
      <ScrollView contentContainerStyle={styles.list}>
        <View style={styles.connectionCard}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>{message('settings.connectionSection')}</Text>
            <View style={styles.connected}>
              <View style={[styles.dot, connected ? styles.dotConnected : styles.dotDisconnected]} />
              <Text style={[styles.connectedText, !connected && styles.disconnectedText]}>
                {connected
                  ? message('settings.connected')
                  : status === 'connecting'
                    ? message('conversation.connecting')
                    : message('settings.disconnected')}
              </Text>
            </View>
          </View>
          <View style={styles.connectionField}>
            <Text style={styles.label}>{message('settings.gateway')}</Text>
            <Text numberOfLines={1} selectable style={styles.value}>
              {connection?.gatewayUrl ?? message('settings.disconnected')}
            </Text>
          </View>
          <View style={styles.connectionField}>
            <Text style={styles.label}>{message('settings.deviceId')}</Text>
            <Text
              accessibilityLabel={
                connection
                  ? format('settings.deviceIdValue', { deviceId: connection.deviceId })
                  : message('settings.deviceIdNone')
              }
              numberOfLines={1}
              selectable
              style={styles.value}
            >
              {connection ? compactDeviceId(connection.deviceId) : message('settings.disconnected')}
            </Text>
          </View>
          <View style={local.actionsCol}>
            <NativeActionButton
              label={message('settings.addAnotherDesktop')}
              icon="plus-outline"
              variant="secondary"
              onPress={() => router.push('/connect')}
            />
            {connection ? (
              <NativeActionButton
                label={message('settings.forgetAction')}
                icon="link-off"
                variant="danger"
                loading={forgetting}
                disabled={forgetting}
                onPress={disconnect}
              />
            ) : (
              <NativeActionButton
                label={message('connect.title')}
                icon="link-outline"
                onPress={() => router.replace('/connect')}
              />
            )}
          </View>
        </View>

        {profiles.length > 0 ? (
          <View style={[styles.connectionCard, local.profilesCard]}>
            <Text style={styles.cardTitle}>{message('settings.savedProfilesTitle')}</Text>
            {profiles.map((profile) => {
              const isActive = profile.id === activeProfileId
              const ping = latencies[profile.id]
              return (
                <View key={profile.id} style={local.profileRow}>
                  <View style={local.profileMain}>
                    <View style={local.profileTitleRow}>
                      <Text numberOfLines={1} style={local.profileLabel}>
                        {profile.label}
                      </Text>
                      {isActive ? (
                        <View style={local.activeBadge}>
                          <Text style={local.activeBadgeText}>{message('settings.savedProfileActive')}</Text>
                        </View>
                      ) : null}
                      {ping !== undefined ? (
                        <Text style={[local.pingText, ping === null && local.pingOffline]}>
                          {ping === null
                            ? message('settings.savedProfileOffline')
                            : format('settings.savedProfileLatency', { ms: ping })}
                        </Text>
                      ) : null}
                    </View>
                    <Text numberOfLines={1} style={local.profileUrl}>
                      {profile.connection.gatewayUrl}
                    </Text>
                  </View>
                  {isActive ? null : (
                    <View style={local.profileButtons}>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          void switchProfile(profile.id).then(() =>
                            showSnackbar(format('settings.savedProfileSwitched', { name: profile.label })),
                          )
                        }}
                        style={({ pressed }) => [local.switchBtn, pressed && local.pressed]}
                      >
                        <Text style={local.switchText}>{message('settings.savedProfileSwitch')}</Text>
                      </Pressable>
                      <Pressable
                        accessibilityLabel={message('settings.savedProfileRemove')}
                        accessibilityRole="button"
                        hitSlop={6}
                        onPress={() => void removeProfile(profile.id, { revokeRemote: true })}
                        style={({ pressed }) => [local.removeBtn, pressed && local.pressed]}
                      >
                        <NativeIcon name="trash-outline" size={15} color={theme.colors.danger} />
                      </Pressable>
                    </View>
                  )}
                </View>
              )
            })}
          </View>
        ) : null}
        <DiagnosticsSettingsCard />
      </ScrollView>
      <ConfirmSheet
        open={confirmingForget}
        title={message('settings.forgetTitle')}
        body={message('settings.forgetBody')}
        confirmLabel={message('settings.forget')}
        onCancel={() => setConfirmingForget(false)}
        onConfirm={forget}
      />
    </>
  )
}

function compactDeviceId(deviceId: string): string {
  return deviceId.length <= 14 ? deviceId : `${deviceId.slice(0, 6)}…${deviceId.slice(-6)}`
}

const makeLocalStyles = (theme: AppTheme) =>
  StyleSheet.create({
    actionsCol: { gap: 10, marginTop: 8 },
    profilesCard: { gap: 10, marginTop: 14 },
    profileRow: {
      alignItems: 'center',
      borderTopColor: theme.colors.borderHairline,
      borderTopWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      gap: 10,
      paddingTop: 10,
    },
    profileMain: { flex: 1, gap: 2, minWidth: 0 },
    profileTitleRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    profileLabel: { color: theme.colors.ink, fontSize: 14, fontWeight: '600', lineHeight: 20 },
    profileUrl: { color: theme.colors.inkTertiary, fontSize: 12, lineHeight: 16 },
    activeBadge: {
      backgroundColor: theme.colors.accentSoft,
      borderRadius: theme.radius.sm,
      paddingHorizontal: 6,
      paddingVertical: 1,
    },
    activeBadgeText: { color: theme.colors.accent, fontSize: 11, fontWeight: '600', lineHeight: 15 },
    pingText: { color: theme.colors.success, fontSize: 11, lineHeight: 15 },
    pingOffline: { color: theme.colors.danger },
    profileButtons: { alignItems: 'center', flexDirection: 'row', gap: 8 },
    switchBtn: {
      backgroundColor: theme.colors.surfaceMuted,
      borderColor: theme.colors.border,
      borderRadius: theme.radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    switchText: { color: theme.colors.accent, fontSize: 12, fontWeight: '600', lineHeight: 16 },
    removeBtn: { alignItems: 'center', height: 30, justifyContent: 'center', width: 30 },
    pressed: { opacity: 0.65 },
  })
