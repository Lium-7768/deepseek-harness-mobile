import { MobileApi, mobileErrorMessage } from '@/api/mobile-api'
import { queryKeys } from '@/api/query-keys'
import { reasoningEffortLabel } from '@/components/model-picker-logic'
import { nativeModelSelectionKey, type NativeModelSelection } from '@/components/native-model-selection'
import { ModelChoiceSheet } from '@/components/settings/model-choice-sheet'
import { catalogModelLabel, selectedCatalogModel } from '@/components/session-selection-logic'
import { format, t as message } from '@/locale'
import { type useConnectionStore } from '@/state/connection'
import { useThemedStyles } from '@/theme/hooks'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Alert, ScrollView, Text } from 'react-native'

import {
  CenteredState,
  ChoiceSheet,
  QueryErrorNotice,
  SettingsFieldRow,
  mergeSettingsNamespace,
  namespace,
  readDefaultModelConfig,
  type SettingsPicker,
} from '@/components/settings/settings-shared'
import { makeSettingsStyles } from '@/components/settings/settings-styles'

export function ModelSettings({
  connection,
}: {
  connection: NonNullable<ReturnType<typeof useConnectionStore.getState>['connection']>
}): React.JSX.Element {
  const styles = useThemedStyles(makeSettingsStyles)
  const client = useMemo(() => new MobileApi(connection), [connection])
  const queryClient = useQueryClient()
  const models = useQuery({
    queryKey: queryKeys.models(connection.gatewayUrl, connection.deviceId),
    queryFn: ({ signal }) => client.withSignal(signal).llmModels(),
  })
  const settings = useQuery({
    queryKey: queryKeys.settings(connection.gatewayUrl, connection.deviceId),
    queryFn: ({ signal }) => client.withSignal(signal).settingsDescribe(),
  })
  const [submitting, setSubmitting] = useState<string | undefined>(undefined)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [effortPicker, setEffortPicker] = useState<SettingsPicker | undefined>(undefined)
  const descriptor = namespace(settings.data, 'agent-default-model')
  const selection = readDefaultModelConfig(descriptor?.value)
  const writable = settings.data?.writable === true && descriptor !== undefined
  const groups = useMemo(() => models.data?.groups ?? [], [models.data?.groups])
  const selectedEntry = useMemo(() => selectedCatalogModel(groups, selection), [groups, selection])
  const efforts = selectedEntry?.reasoning?.efforts ?? []
  const activeEffort = selection?.reasoningEffort ?? selectedEntry?.reasoning?.defaultEffort
  const chooseDefaultModel = (next: NativeModelSelection): void => {
    if (!writable || submitting !== undefined) return
    const key = nativeModelSelectionKey(next.provider, next.model)
    const nextEntry = selectedCatalogModel(groups, next)
    const defaultEffort = nextEntry?.reasoning?.defaultEffort
    setSubmitting(key)
    void client
      .settingsMutate({
        ns: 'agent-default-model',
        expectedRevision: descriptor.revision,
        ops: [
          { op: 'set', path: ['provider'], value: next.provider },
          { op: 'set', path: ['model'], value: next.model },
          defaultEffort === undefined
            ? { op: 'unset', path: ['reasoningEffort'] }
            : { op: 'set', path: ['reasoningEffort'], value: defaultEffort },
        ],
      })
      .then((updated) => {
        const settingsKey = queryKeys.settings(connection.gatewayUrl, connection.deviceId)
        queryClient.setQueryData(settingsKey, (current: typeof settings.data) =>
          mergeSettingsNamespace(current, updated),
        )
        void queryClient.invalidateQueries({ queryKey: settingsKey })
        Alert.alert(message('settings.modelSavedTitle'), message('settings.modelAppliesToNewSessions'))
      })
      .catch((error) =>
        Alert.alert(
          message('settings.modelSaveFailedTitle'),
          mobileErrorMessage(error, message('settings.modelSaveFailedBody')),
        ),
      )
      .finally(() => setSubmitting(undefined))
  }
  const chooseDefaultEffort = (nextEffort: string): void => {
    if (!writable || submitting !== undefined || selection === undefined) return
    setEffortPicker(undefined)
    if (nextEffort === selection.reasoningEffort) return
    setSubmitting(`effort:${nextEffort}`)
    void client
      .settingsMutate({
        ns: 'agent-default-model',
        expectedRevision: descriptor.revision,
        ops: [{ op: 'set', path: ['reasoningEffort'], value: nextEffort }],
      })
      .then((updated) => {
        const settingsKey = queryKeys.settings(connection.gatewayUrl, connection.deviceId)
        queryClient.setQueryData(settingsKey, (current: typeof settings.data) =>
          mergeSettingsNamespace(current, updated),
        )
        void queryClient.invalidateQueries({ queryKey: settingsKey })
        Alert.alert(message('settings.modelSavedTitle'), message('settings.modelAppliesToNewSessions'))
      })
      .catch((error) =>
        Alert.alert(
          message('settings.modelSaveFailedTitle'),
          mobileErrorMessage(error, message('settings.modelSaveFailedBody')),
        ),
      )
      .finally(() => setSubmitting(undefined))
  }
  if (models.isPending || settings.isPending) return <CenteredState text={message('settings.loadingModels')} />
  return (
    <ScrollView contentContainerStyle={styles.list}>
      {models.isError ? (
        <QueryErrorNotice
          text={mobileErrorMessage(models.error, message('settings.modelsLoadFailed'))}
          onRetry={() => void models.refetch()}
        />
      ) : null}
      {settings.isError ? (
        <QueryErrorNotice
          text={mobileErrorMessage(settings.error, message('settings.defaultModelLoadFailed'))}
          onRetry={() => void settings.refetch()}
        />
      ) : null}
      <SettingsFieldRow
        description={message('settings.modelScopeNote')}
        disabled={!writable || models.isError || submitting !== undefined}
        label={message('settings.defaultModel')}
        onPress={
          writable
            ? () => {
                setPickerOpen(true)
              }
            : undefined
        }
        value={selection === undefined ? message('settings.noModels') : catalogModelLabel(groups, selection)}
      />
      {selection !== undefined && efforts.length > 0 ? (
        <SettingsFieldRow
          description={message('settings.defaultReasoningEffortNote')}
          disabled={!writable || models.isError || submitting !== undefined}
          label={message('settings.defaultReasoningEffort')}
          onPress={
            writable
              ? () => {
                  setEffortPicker({
                    title: message('settings.defaultReasoningEffort'),
                    value: activeEffort ?? '',
                    options: efforts.map((effort) => ({
                      label: reasoningEffortLabel(effort.id, efforts),
                      value: effort.id,
                    })),
                    onSelect: chooseDefaultEffort,
                  })
                }
              : undefined
          }
          value={
            activeEffort === undefined ? message('settings.noModels') : reasoningEffortLabel(activeEffort, efforts)
          }
        />
      ) : null}
      {groups.length === 0 && !models.isError ? <Text style={styles.muted}>{message('settings.noModels')}</Text> : null}
      {models.data?.failures.map((failure) => (
        <Text key={failure.id} style={styles.warning}>
          {format('settings.modelDirectoryUnavailable', { name: failure.name })}
        </Text>
      ))}
      {!writable ? <Text style={styles.notice}>{message('settings.modelManagedByDesktop')}</Text> : null}
      <ModelChoiceSheet
        groups={groups}
        loading={models.isFetching}
        onClose={() => setPickerOpen(false)}
        onSelect={chooseDefaultModel}
        open={pickerOpen}
        selection={selection}
        submitting={submitting}
      />
      <ChoiceSheet picker={effortPicker} onClose={() => setEffortPicker(undefined)} />
    </ScrollView>
  )
}
