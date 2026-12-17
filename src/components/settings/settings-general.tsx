import { MobileApi, mobileErrorMessage } from '@/api/mobile-api'
import { queryKeys } from '@/api/query-keys'
import {
  COLLAPSE_TIMINGS,
  FOLDED_REPLIES,
  PERFORMANCE_USAGE_MODES,
  TRANSCRIPT_VIEW_MODES,
  readChatPresentationPolicy,
  type CollapseTiming,
  type FoldedReplies,
  type PerformanceUsageMode,
  type TranscriptViewMode,
} from '@/components/chat-presentation-policy'
import { NativeIcon } from '@/components/native-icon'
import { agentPresetDescription, agentPresetName } from '@/components/session-composer-logic'
import { format, t as message } from '@/locale'
import { useAppearanceStore } from '@/state/appearance'
import { type useConnectionStore } from '@/state/connection'
import { useNotificationPrivacyStore } from '@/state/notification-privacy'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import Constants from 'expo-constants'
import { useEffect, useMemo, useState } from 'react'
import { Alert, Pressable, ScrollView, Text, View } from 'react-native'

import { ConfirmSheet } from '@/components/confirm-sheet'
import { SettingsKeepAwakeRow } from '@/components/settings/settings-device-card'
import {
  APPEARANCES,
  CenteredState,
  ChoiceSheet,
  PERMISSION_CHOICES,
  QueryErrorNotice,
  SettingsFieldRow,
  mergeSettingsNamespace,
  namespace,
  namespaceValue,
  permissionLabel,
  readRecord,
  readString,
  type SettingsPicker,
} from '@/components/settings/settings-shared'
import { makeSettingsStyles } from '@/components/settings/settings-styles'

export function GeneralSettings({
  connection,
}: {
  connection: NonNullable<ReturnType<typeof useConnectionStore.getState>['connection']>
}): React.JSX.Element {
  const palette = useAppTheme()
  const styles = useThemedStyles(makeSettingsStyles)
  const client = useMemo(() => new MobileApi(connection), [connection])
  const queryClient = useQueryClient()
  const settings = useQuery({
    queryKey: queryKeys.settings(connection.gatewayUrl, connection.deviceId),
    queryFn: ({ signal }) => client.withSignal(signal).settingsDescribe(),
  })
  const presets = useQuery({
    queryKey: queryKeys.agentPresets(connection.gatewayUrl, connection.deviceId),
    queryFn: ({ signal }) => client.withSignal(signal).agentPresets(),
  })
  const [saving, setSaving] = useState(false)
  const [picker, setPicker] = useState<SettingsPicker | undefined>(undefined)
  const [confirmingFullAccess, setConfirmingFullAccess] = useState(false)
  const setAppearancePreference = useAppearanceStore((state) => state.setPreference)
  const hideNotificationDetails = useNotificationPrivacyStore((state) => state.hideDetails)
  const setHideNotificationDetails = useNotificationPrivacyStore((state) => state.setHideDetails)
  useEffect(() => {
    void useNotificationPrivacyStore.getState().initialize()
  }, [])
  const writable = settings.data?.writable === true
  const presetDefault =
    readString(readRecord(namespaceValue(settings.data, 'agent-presets'))?.default) ??
    presets.data?.presets.find((item) => item.isDefault)?.id
  const busyEnter =
    readString(readRecord(namespaceValue(settings.data, 'ui-conversation'))?.busyEnter) === 'steer' ? 'steer' : 'queue'
  const chatPolicy = readChatPresentationPolicy(settings.data)
  const transcriptViewLabel = (mode: TranscriptViewMode): string =>
    mode === 'compact'
      ? message('settings.transcriptViewCompact')
      : mode === 'standard'
        ? message('settings.transcriptViewStandard')
        : mode === 'verbose'
          ? message('settings.transcriptViewVerbose')
          : message('settings.transcriptViewDetailed')
  const collapseTimingLabel = (timing: CollapseTiming): string =>
    timing === 'next-input' ? message('settings.collapseTimingNextInput') : message('settings.collapseTimingCompletion')
  const foldedRepliesLabel = (replies: FoldedReplies): string =>
    replies === 'final' ? message('settings.foldedRepliesFinal') : message('settings.foldedRepliesAll')
  const performanceUsageLabel = (mode: PerformanceUsageMode): string =>
    mode === 'compact' ? message('settings.performanceUsageCompact') : message('settings.performanceUsageDetailed')
  const sessionLogDescriptor = namespace(settings.data, 'session-log-deepseek')
  const sessionLogEnabled = readRecord(namespaceValue(settings.data, 'session-log-deepseek'))?.enabled === true
  const permissionDefault =
    readString(readRecord(namespaceValue(settings.data, 'permission'))?.defaultPreset) ?? 'workspace-write'
  // The phone renders its own stored preference: the desktop value describes the
  // desktop window, and the two clients can legitimately differ.
  const appearance = useAppearanceStore((state) => state.preference)
  // The desktop prints its own release in General; the phone prints the version the
  // manifest embedded, so a support report names the build the reader is holding.
  const appVersion = Constants.expoConfig?.version
  const save = (ns: string, patch: Record<string, unknown>, success: string): void => {
    const descriptor = namespace(settings.data, ns)
    setSaving(true)
    void client
      .settingsUpdate({ ns, patch, ...(descriptor === undefined ? {} : { expectedRevision: descriptor.revision }) })
      .then((updated) => {
        const key = queryKeys.settings(connection.gatewayUrl, connection.deviceId)
        queryClient.setQueryData(key, (current: typeof settings.data) => mergeSettingsNamespace(current, updated))
        void queryClient.invalidateQueries({ queryKey: key })
        Alert.alert(message('settings.savedTitle'), success)
      })
      .catch((error) =>
        Alert.alert(message('settings.saveFailedTitle'), mobileErrorMessage(error, message('settings.saveFailedBody'))),
      )
      .finally(() => setSaving(false))
  }
  const chooseMode = (preset: string): void => {
    setPicker(undefined)
    save('agent-presets', { default: preset }, message('settings.modeAppliesToNewSessions'))
  }
  const choosePermission = (permission: string): void => {
    setPicker(undefined)
    if (permission === 'danger-full-access') {
      setConfirmingFullAccess(true)
      return
    }
    save('permission', { defaultPreset: permission }, message('settings.permissionWorkspace'))
  }
  if (settings.isPending || presets.isPending) return <CenteredState text={message('settings.loading')} />
  const modeLabel =
    presets.data?.presets.find((item) => item.id === presetDefault) === undefined
      ? presetDefault
      : agentPresetName(presets.data.presets.find((item) => item.id === presetDefault)!)
  return (
    <>
      <ScrollView contentContainerStyle={styles.list}>
        {/* The section bar already names this page; the top line states only
            what the phone may change. */}
        <Text style={styles.subtitle}>{message('settings.mobileScopeNote')}</Text>
        {settings.isError ? (
          <QueryErrorNotice
            text={mobileErrorMessage(settings.error, message('settings.loadFailed'))}
            onRetry={() => void settings.refetch()}
          />
        ) : null}
        {presets.isError ? (
          <QueryErrorNotice
            text={mobileErrorMessage(presets.error, message('settings.presetsLoadFailed'))}
            onRetry={() => void presets.refetch()}
          />
        ) : null}
        {/* One list: the desktop's rows hold a 16px rhythm and their own
            hairline, so the column adds no gap between them. */}
        <View>
          <SettingsFieldRow
            label={message('settings.modeSectionTitle')}
            description={message('settings.modeSectionDescription')}
            disabled={!writable || saving}
            value={modeLabel ?? message('settings.noPresetsConfigured')}
            onPress={() =>
              setPicker({
                title: message('settings.modeSectionTitle'),
                value: presetDefault,
                options: (presets.data?.presets ?? []).map((item) => ({
                  value: item.id,
                  label: agentPresetName(item),
                  description: agentPresetDescription(item),
                  disabled: item.broken !== undefined,
                })),
                onSelect: chooseMode,
              })
            }
          />
          <SettingsFieldRow
            label={message('settings.permissionSectionTitle')}
            description={message('settings.permissionSectionDescription')}
            disabled={!writable || saving}
            value={permissionLabel(permissionDefault)}
            onPress={() =>
              setPicker({
                title: message('settings.permissionSectionTitle'),
                value: permissionDefault,
                options: PERMISSION_CHOICES.map((choice) => ({ value: choice, label: permissionLabel(choice) })),
                onSelect: choosePermission,
              })
            }
          />
          <SettingsFieldRow
            label={message('settings.language')}
            description={message('settings.languageDetail')}
            disabled
            value={message('settings.languageValue')}
          />
          <View style={styles.appearanceGroup}>
            <View style={styles.fieldText}>
              <Text style={styles.fieldLabel}>{message('settings.appearance')}</Text>
              <Text style={styles.fieldDescription}>{message('settings.appearanceDetail')}</Text>
            </View>
            <View style={styles.appearanceCards}>
              {APPEARANCES.map((item) => {
                const selected = appearance === item.id
                return (
                  <Pressable
                    android_ripple={{ borderless: false }}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected, disabled: saving || selected }}
                    disabled={saving || selected}
                    key={item.id}
                    onPress={() => {
                      void setAppearancePreference(item.id)
                      // Recorded on the desktop too, so its settings page agrees with
                      // the phone rather than keeping a stale theme preference.
                      if (writable) save('ui-theme', { preference: item.id }, message('settings.appearanceSaved'))
                    }}
                    style={({ pressed }) => [
                      styles.appearanceCard,
                      selected && styles.appearanceCardSelected,
                      saving && styles.appearanceCardDisabled,
                      pressed && styles.pressed,
                    ]}
                  >
                    <NativeIcon
                      name={item.icon}
                      color={selected ? palette.colors.ink : palette.colors.inkTertiary}
                      size={20}
                    />
                    <Text style={styles.appearanceLabel}>{message(item.label)}</Text>
                  </Pressable>
                )
              })}
            </View>
          </View>
          <SettingsFieldRow
            label={message('settings.enterBehavior')}
            description={message('settings.enterBehaviorDetail')}
            disabled={!writable || saving}
            value={message(busyEnter === 'steer' ? 'settings.enterBehaviorSteer' : 'settings.enterBehaviorQueue')}
            onPress={() =>
              setPicker({
                title: message('settings.enterBehavior'),
                value: busyEnter,
                options: [
                  { value: 'queue', label: message('settings.enterBehaviorQueue') },
                  { value: 'steer', label: message('settings.enterBehaviorSteer') },
                ],
                onSelect: (choice) =>
                  save('ui-conversation', { busyEnter: choice }, message('settings.enterBehaviorSaved')),
              })
            }
          />
          <SettingsFieldRow
            label={message('settings.transcriptView')}
            description={message('settings.transcriptViewDetail')}
            disabled={!writable || saving}
            value={transcriptViewLabel(chatPolicy.mode)}
            onPress={() =>
              setPicker({
                title: message('settings.transcriptView'),
                value: chatPolicy.mode,
                options: TRANSCRIPT_VIEW_MODES.map((mode) => ({ value: mode, label: transcriptViewLabel(mode) })),
                onSelect: (choice) =>
                  save('ui-chat', { transcriptView: choice }, message('settings.transcriptViewSaved')),
              })
            }
          />
          <SettingsFieldRow
            label={message('settings.collapseTiming')}
            description={message('settings.collapseTimingDetail')}
            disabled={!writable || saving}
            value={collapseTimingLabel(chatPolicy.collapseTiming)}
            onPress={() =>
              setPicker({
                title: message('settings.collapseTiming'),
                value: chatPolicy.collapseTiming,
                options: COLLAPSE_TIMINGS.map((timing) => ({ value: timing, label: collapseTimingLabel(timing) })),
                onSelect: (choice) =>
                  save('ui-chat', { collapseTiming: choice }, message('settings.collapseTimingSaved')),
              })
            }
          />
          {chatPolicy.mode === 'verbose' ? null : (
            <SettingsFieldRow
              label={message('settings.foldedReplies')}
              description={message('settings.foldedRepliesDetail')}
              disabled={!writable || saving}
              value={foldedRepliesLabel(chatPolicy.foldedReplies)}
              onPress={() =>
                setPicker({
                  title: message('settings.foldedReplies'),
                  value: chatPolicy.foldedReplies,
                  options: FOLDED_REPLIES.map((replies) => ({ value: replies, label: foldedRepliesLabel(replies) })),
                  onSelect: (choice) =>
                    save('ui-chat', { foldedReplies: choice }, message('settings.foldedRepliesSaved')),
                })
              }
            />
          )}
          <SettingsFieldRow
            label={message('settings.performanceUsage')}
            description={message('settings.performanceUsageDetail')}
            disabled={!writable || saving}
            value={performanceUsageLabel(chatPolicy.performanceUsage)}
            onPress={() =>
              setPicker({
                title: message('settings.performanceUsage'),
                value: chatPolicy.performanceUsage,
                options: PERFORMANCE_USAGE_MODES.map((mode) => ({ value: mode, label: performanceUsageLabel(mode) })),
                onSelect: (choice) =>
                  save('ui-chat', { performanceUsage: choice }, message('settings.performanceUsageSaved')),
              })
            }
          />
          {sessionLogDescriptor === undefined ? null : (
            <SettingsFieldRow
              label={message('settings.sessionLogTitle')}
              description={message('settings.sessionLogDetail')}
              disabled={!writable || saving}
              value={message(sessionLogEnabled ? 'settings.toggleOn' : 'settings.toggleOff')}
              onPress={() =>
                setPicker({
                  title: message('settings.sessionLogTitle'),
                  value: sessionLogEnabled ? 'on' : 'off',
                  options: [
                    { value: 'on', label: message('settings.toggleOn') },
                    { value: 'off', label: message('settings.toggleOff') },
                  ],
                  onSelect: (choice) => {
                    setPicker(undefined)
                    save('session-log-deepseek', { enabled: choice === 'on' }, message('settings.sessionLogSaved'))
                  },
                })
              }
            />
          )}
          <SettingsFieldRow
            label={message('settings.notificationDetails')}
            description={message('settings.notificationDetailsDetail')}
            disabled={false}
            value={message(
              hideNotificationDetails ? 'settings.notificationDetailsHidden' : 'settings.notificationDetailsShown',
            )}
            onPress={() =>
              setPicker({
                title: message('settings.notificationDetails'),
                value: hideNotificationDetails ? 'hide' : 'show',
                options: [
                  { value: 'show', label: message('settings.notificationDetailsShown') },
                  { value: 'hide', label: message('settings.notificationDetailsHidden') },
                ],
                onSelect: (choice) => {
                  setPicker(undefined)
                  void setHideNotificationDetails(choice === 'hide')
                },
              })
            }
          />
          <SettingsKeepAwakeRow onOpenPicker={(next) => setPicker(next)} />
          {appVersion === undefined ? null : (
            <Text style={styles.versionRow}>{format('settings.currentVersion', { version: appVersion })}</Text>
          )}
        </View>
        {!writable ? <Text style={styles.notice}>{message('settings.readOnlyProvider')}</Text> : null}
        <ChoiceSheet picker={picker} onClose={() => setPicker(undefined)} />
      </ScrollView>
      <ConfirmSheet
        open={confirmingFullAccess}
        title={message('settings.fullAccessTitle')}
        body={message('settings.fullAccessBody')}
        confirmLabel={message('common.continue')}
        onCancel={() => setConfirmingFullAccess(false)}
        onConfirm={() => {
          setConfirmingFullAccess(false)
          save('permission', { defaultPreset: 'danger-full-access' }, message('settings.permissionFull'))
        }}
      />
    </>
  )
}
