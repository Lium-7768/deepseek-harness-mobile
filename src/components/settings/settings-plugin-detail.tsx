import { type MobileApi, mobileErrorMessage } from '@/api/mobile-api'
import { queryKeys } from '@/api/query-keys'
import { NativeActionButton } from '@/components/native-action-button'
import { NativeIcon } from '@/components/native-icon'
import type { ConfigurablePluginGroup } from '@/components/settings/settings-labels'
import {
  allCatalogSubagentRoutes,
  readAllowedSubagentModels,
  subagentRouteKey,
  toggleAllowedSubagentModel,
} from '@/components/settings/subagent-allowed-models'
import {
  ChoiceSheet,
  QueryErrorNotice,
  SettingsFieldRow,
  mergeSettingsNamespace,
  namespace,
  namespaceValue,
  readRecord,
  readString,
  type SettingsPicker,
} from '@/components/settings/settings-shared'
import { makeSettingsStyles } from '@/components/settings/settings-styles'
import { format, t as message } from '@/locale'
import { showSnackbar } from '@/state/snackbar'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import type { MobileSettingsPathOp, MobileSettingsPayload, MobileWebProviderOption } from '@/types/mobile'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'

function readNumText(record: Record<string, unknown> | undefined, field: string): string {
  const v = record?.[field]
  return typeof v === 'number' && Number.isFinite(v) ? String(v) : ''
}

function hasUserOverride(data: MobileSettingsPayload | undefined, ns: string, field: string): boolean {
  const desc = namespace(data, ns)
  const userRec = readRecord(desc?.user)
  return userRec !== undefined && Object.prototype.hasOwnProperty.call(userRec, field)
}

function parseIntegerInput(
  raw: string,
  opts: { min: number; max?: number; errorMessage: string },
): { ok: true; op: MobileSettingsPathOp; field: string } | { ok: false; error: string } {
  const trimmed = raw.trim()
  if (trimmed === '') {
    return { ok: true, op: { op: 'unset', path: [] }, field: '' }
  }
  if (!/^\d+$/.test(trimmed)) {
    return { ok: false, error: opts.errorMessage }
  }
  const num = Number(trimmed)
  if (!Number.isSafeInteger(num) || num < opts.min || (opts.max !== undefined && num > opts.max)) {
    return { ok: false, error: opts.errorMessage }
  }
  return { ok: true, op: { op: 'set', path: [], value: num }, field: '' }
}

function formatWebProviderLabel(id: string | undefined, list: readonly MobileWebProviderOption[]): string {
  if (!id) return message('settings.webProviderAuto')
  const match = list.find((p) => p.id === id)
  if (match?.title) return match.title
  if (id === 'deepseek-search') return message('settings.webProviderDeepSeek')
  if (id === 'deepseek-official') return message('settings.webProviderLegacy')
  if (id === 'http') return message('settings.webProviderLocal')
  if (id === 'deepseek-fetch') return message('settings.webProviderDeepSeekFetch')
  return format('settings.webProviderMissing', { id })
}

export function PluginDetailSettings({
  client,
  connection,
  group,
  onBack,
  settingsData,
}: {
  client: MobileApi
  connection: { gatewayUrl: string; deviceId: string }
  group: ConfigurablePluginGroup
  onBack: () => void
  settingsData: MobileSettingsPayload
}): React.JSX.Element {
  const theme = useAppTheme()
  const styles = useThemedStyles(makeSettingsStyles)
  const local = useThemedStyles(makeLocalStyles)
  const queryClient = useQueryClient()
  const writable = settingsData.writable === true
  const [saving, setSaving] = useState(false)
  const [errorText, setErrorText] = useState<string | undefined>(undefined)
  const [picker, setPicker] = useState<SettingsPicker | undefined>(undefined)

  const shellNs = namespace(settingsData, 'pwsh-sandbox') !== undefined ? 'pwsh-sandbox' : 'bash-sandbox'
  const agentLoopRec = readRecord(namespaceValue(settingsData, 'agent-loop'))
  const shellRec = readRecord(namespaceValue(settingsData, shellNs))
  const subagentRec = readRecord(namespaceValue(settingsData, 'subagent'))
  const subagentModelDesc = namespace(settingsData, 'subagent-model-selection-settings')
  const subagentModelRec = readRecord(namespaceValue(settingsData, 'subagent-model-selection-settings'))
  const webRec = readRecord(namespaceValue(settingsData, 'web'))
  const webApiDesc = namespace(settingsData, 'web-deepseek-api')
  const webApiRec = readRecord(namespaceValue(settingsData, 'web-deepseek-api'))
  const webLegacyDesc = namespace(settingsData, 'web-search-deepseek')
  const webLegacyRec = readRecord(namespaceValue(settingsData, 'web-search-deepseek'))

  const [maxParallel, setMaxParallel] = useState(() => readNumText(agentLoopRec, 'maxParallelToolCalls'))
  const [timeoutMs, setTimeoutMs] = useState(() => readNumText(shellRec, 'timeoutMs'))
  const [maxOutputBytes, setMaxOutputBytes] = useState(() => readNumText(shellRec, 'maxOutputBytes'))
  const [maxDepth, setMaxDepth] = useState(() => readNumText(subagentRec, 'maxDepth'))
  const [maxActive, setMaxActive] = useState(() => readNumText(subagentRec, 'maxActiveSubagents'))
  const [webCount, setWebCount] = useState(() => readNumText(webApiRec, 'count'))
  const [webMaxUses, setWebMaxUses] = useState(() => readNumText(webLegacyRec, 'maxUses'))

  useEffect(() => {
    setMaxParallel(readNumText(readRecord(namespaceValue(settingsData, 'agent-loop')), 'maxParallelToolCalls'))
    setTimeoutMs(readNumText(readRecord(namespaceValue(settingsData, shellNs)), 'timeoutMs'))
    setMaxOutputBytes(readNumText(readRecord(namespaceValue(settingsData, shellNs)), 'maxOutputBytes'))
    setMaxDepth(readNumText(readRecord(namespaceValue(settingsData, 'subagent')), 'maxDepth'))
    setMaxActive(readNumText(readRecord(namespaceValue(settingsData, 'subagent')), 'maxActiveSubagents'))
    setWebCount(readNumText(readRecord(namespaceValue(settingsData, 'web-deepseek-api')), 'count'))
    setWebMaxUses(readNumText(readRecord(namespaceValue(settingsData, 'web-search-deepseek')), 'maxUses'))
  }, [settingsData, shellNs])

  const subagentModelsEnabled = subagentModelRec?.enabled === true
  const allowedSubagentRoutes = readAllowedSubagentModels(subagentModelRec)
  const allowedSubagentKeys = new Set(allowedSubagentRoutes.map(subagentRouteKey))
  const modelCatalog = useQuery({
    enabled: group === 'subagent' && subagentModelsEnabled,
    queryKey: queryKeys.models(connection.gatewayUrl, connection.deviceId),
    queryFn: ({ signal }) => client.withSignal(signal).llmModels(),
  })
  const webProviders = useQuery({
    enabled: group === 'web',
    queryKey: queryKeys.webProviders(connection.gatewayUrl, connection.deviceId),
    queryFn: ({ signal }) => client.withSignal(signal).listWebProviders(),
  })

  const mutateNamespaces = async (batches: Array<{ ns: string; ops: MobileSettingsPathOp[] }>): Promise<void> => {
    setErrorText(undefined)
    setSaving(true)
    const key = queryKeys.settings(connection.gatewayUrl, connection.deviceId)
    try {
      for (const batch of batches) {
        if (batch.ops.length === 0) continue
        const desc = namespace(settingsData, batch.ns)
        const updated = await client.settingsMutate({
          ns: batch.ns,
          ops: batch.ops,
          ...(desc === undefined ? {} : { expectedRevision: desc.revision }),
        })
        queryClient.setQueryData(key, (current: MobileSettingsPayload | undefined) =>
          mergeSettingsNamespace(current, updated),
        )
      }
      void queryClient.invalidateQueries({ queryKey: key })
      showSnackbar(message('settings.savedTitle'))
    } catch (err) {
      setErrorText(mobileErrorMessage(err, message('settings.saveFailedBody')))
    } finally {
      setSaving(false)
    }
  }

  const saveNumberForm = async (): Promise<void> => {
    if (group === 'agent-loop') {
      const parsed = parseIntegerInput(maxParallel, {
        min: 1,
        errorMessage: message('settings.pluginInvalidPositiveInt'),
      })
      if (!parsed.ok) {
        setErrorText(parsed.error)
        return
      }
      await mutateNamespaces([{ ns: 'agent-loop', ops: [{ ...parsed.op, path: ['maxParallelToolCalls'] }] }])
      return
    }
    if (group === 'shell') {
      const p1 = parseIntegerInput(timeoutMs, { min: 1, errorMessage: message('settings.pluginInvalidPositiveInt') })
      if (!p1.ok) {
        setErrorText(p1.error)
        return
      }
      const p2 = parseIntegerInput(maxOutputBytes, {
        min: 1,
        errorMessage: message('settings.pluginInvalidPositiveInt'),
      })
      if (!p2.ok) {
        setErrorText(p2.error)
        return
      }
      await mutateNamespaces([
        {
          ns: shellNs,
          ops: [
            { ...p1.op, path: ['timeoutMs'] },
            { ...p2.op, path: ['maxOutputBytes'] },
          ],
        },
      ])
      return
    }
    if (group === 'subagent') {
      const p1 = parseIntegerInput(maxDepth, {
        min: 0,
        errorMessage: message('settings.pluginInvalidNonNegativeInt'),
      })
      if (!p1.ok) {
        setErrorText(p1.error)
        return
      }
      const p2 = parseIntegerInput(maxActive, {
        min: 1,
        errorMessage: message('settings.pluginInvalidPositiveInt'),
      })
      if (!p2.ok) {
        setErrorText(p2.error)
        return
      }
      await mutateNamespaces([
        {
          ns: 'subagent',
          ops: [
            { ...p1.op, path: ['maxDepth'] },
            { ...p2.op, path: ['maxActiveSubagents'] },
          ],
        },
      ])
      return
    }
    if (group === 'web') {
      const batches: Array<{ ns: string; ops: MobileSettingsPathOp[] }> = []
      if (webApiDesc !== undefined) {
        const pCount = parseIntegerInput(webCount, {
          min: 1,
          max: 50,
          errorMessage: message('settings.pluginInvalidCount'),
        })
        if (!pCount.ok) {
          setErrorText(pCount.error)
          return
        }
        batches.push({ ns: 'web-deepseek-api', ops: [{ ...pCount.op, path: ['count'] }] })
      }
      if (webLegacyDesc !== undefined) {
        const pUses = parseIntegerInput(webMaxUses, {
          min: 1,
          errorMessage: message('settings.pluginInvalidPositiveInt'),
        })
        if (!pUses.ok) {
          setErrorText(pUses.error)
          return
        }
        batches.push({ ns: 'web-search-deepseek', ops: [{ ...pUses.op, path: ['maxUses'] }] })
      }
      await mutateNamespaces(batches)
    }
  }

  const renderNumInput = (opts: {
    label: string
    hint: string
    ns: string
    field: string
    value: string
    onChange: (next: string) => void
  }) => {
    const overridden = hasUserOverride(settingsData, opts.ns, opts.field)
    return (
      <View style={local.inputBlock}>
        <View style={local.inputHeader}>
          <Text style={styles.fieldLabel}>{opts.label}</Text>
          {overridden ? <Text style={styles.pluginCardTag}>{message('settings.pluginOverriddenTag')}</Text> : null}
          {overridden && writable ? (
            <Pressable
              accessibilityRole="button"
              disabled={saving}
              hitSlop={6}
              onPress={() => void mutateNamespaces([{ ns: opts.ns, ops: [{ op: 'unset', path: [opts.field] }] }])}
              style={({ pressed }) => [local.resetLink, pressed && styles.pressed]}
            >
              <Text style={local.resetText}>{message('settings.pluginResetDefault')}</Text>
            </Pressable>
          ) : null}
        </View>
        <Text style={styles.fieldDescription}>{opts.hint}</Text>
        <TextInput
          accessibilityLabel={opts.label}
          editable={writable && !saving}
          keyboardType="number-pad"
          onChangeText={opts.onChange}
          placeholder={message('settings.pluginDefaultPlaceholder')}
          placeholderTextColor={theme.colors.inkFaint}
          style={[local.numberInput, (!writable || saving) && styles.selectDisabled]}
          value={opts.value}
        />
      </View>
    )
  }

  const title =
    group === 'agent-loop'
      ? message('settings.agentLoopTitle')
      : group === 'shell'
        ? message('settings.shellTitle')
        : group === 'subagent'
          ? message('settings.subagentTitle')
          : message('settings.webSearchTitle')
  const description =
    group === 'agent-loop'
      ? message('settings.agentLoopDescription')
      : group === 'shell'
        ? message('settings.shellDescription')
        : group === 'subagent'
          ? message('settings.subagentDescription')
          : message('settings.webSearchDescription')

  const searchProviders = webProviders.data?.search ?? []
  const fetchProviders = webProviders.data?.fetch ?? []
  const currentSearchProvider = readString(webRec?.searchProvider)
  const currentFetchProvider = readString(webRec?.fetchProvider)

  return (
    <>
      <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        <Pressable
          accessibilityLabel={message('settings.pluginBackToList')}
          accessibilityRole="button"
          onPress={onBack}
          style={({ pressed }) => [local.backRow, pressed && styles.pressed]}
        >
          <NativeIcon name="chevron-left-outline" size={16} color={theme.colors.accent} />
          <Text style={local.backText}>{message('settings.pluginBackToList')}</Text>
        </Pressable>
        <View style={styles.header}>
          <Text style={styles.sectionTitle}>{title}</Text>
          <Text style={styles.subtitle}>{description}</Text>
        </View>
        {errorText ? <Text style={styles.notice}>{errorText}</Text> : null}
        {group === 'agent-loop'
          ? renderNumInput({
              label: message('settings.agentLoopMaxParallel'),
              hint: message('settings.agentLoopMaxParallelHint'),
              ns: 'agent-loop',
              field: 'maxParallelToolCalls',
              value: maxParallel,
              onChange: setMaxParallel,
            })
          : null}
        {group === 'shell' ? (
          <>
            {renderNumInput({
              label: message('settings.shellTimeoutMs'),
              hint: message('settings.shellTimeoutMsHint'),
              ns: shellNs,
              field: 'timeoutMs',
              value: timeoutMs,
              onChange: setTimeoutMs,
            })}
            {renderNumInput({
              label: message('settings.shellMaxOutputBytes'),
              hint: message('settings.shellMaxOutputBytesHint'),
              ns: shellNs,
              field: 'maxOutputBytes',
              value: maxOutputBytes,
              onChange: setMaxOutputBytes,
            })}
          </>
        ) : null}
        {group === 'subagent' ? (
          <>
            {namespace(settingsData, 'subagent') !== undefined ? (
              <>
                {renderNumInput({
                  label: message('settings.subagentMaxDepth'),
                  hint: message('settings.subagentMaxDepthHint'),
                  ns: 'subagent',
                  field: 'maxDepth',
                  value: maxDepth,
                  onChange: setMaxDepth,
                })}
                {renderNumInput({
                  label: message('settings.subagentMaxActive'),
                  hint: message('settings.subagentMaxActiveHint'),
                  ns: 'subagent',
                  field: 'maxActiveSubagents',
                  value: maxActive,
                  onChange: setMaxActive,
                })}
              </>
            ) : null}
            {subagentModelDesc !== undefined ? (
              <SettingsFieldRow
                label={message('settings.subagentModelSelectionToggle')}
                description={message('settings.subagentModelSelectionHint')}
                disabled={!writable || saving}
                value={message(subagentModelRec?.enabled === true ? 'settings.toggleOn' : 'settings.toggleOff')}
                onPress={() =>
                  setPicker({
                    title: message('settings.subagentModelSelectionToggle'),
                    value: subagentModelRec?.enabled === true ? 'on' : 'off',
                    options: [
                      { value: 'on', label: message('settings.toggleOn') },
                      { value: 'off', label: message('settings.toggleOff') },
                    ],
                    onSelect: (choice) => {
                      setPicker(undefined)
                      void mutateNamespaces([
                        {
                          ns: 'subagent-model-selection-settings',
                          ops: [{ op: 'set', path: ['enabled'], value: choice === 'on' }],
                        },
                      ])
                    },
                  })
                }
              />
            ) : null}
            {subagentModelDesc !== undefined && subagentModelsEnabled ? (
              <View style={local.allowedSection}>
                <View style={local.inputHeader}>
                  <Text style={styles.fieldLabel}>{message('settings.subagentAllowedModelsTitle')}</Text>
                  {writable && (modelCatalog.data?.groups?.length ?? 0) > 0 ? (
                    <View style={local.bulkActions}>
                      <Pressable
                        accessibilityRole="button"
                        disabled={saving}
                        onPress={() => {
                          const all = allCatalogSubagentRoutes(modelCatalog.data?.groups ?? [])
                          void mutateNamespaces([
                            {
                              ns: 'subagent-model-selection-settings',
                              ops: [{ op: 'set', path: ['allowedModels'], value: all }],
                            },
                          ])
                        }}
                        style={({ pressed }) => [pressed && styles.pressed]}
                      >
                        <Text style={local.resetText}>{message('settings.subagentAllowedModelsSelectAll')}</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        disabled={saving || allowedSubagentRoutes.length === 0}
                        onPress={() => {
                          void mutateNamespaces([
                            {
                              ns: 'subagent-model-selection-settings',
                              ops: [{ op: 'set', path: ['allowedModels'], value: [] }],
                            },
                          ])
                        }}
                        style={({ pressed }) => [pressed && styles.pressed]}
                      >
                        <Text style={local.resetText}>{message('settings.subagentAllowedModelsClear')}</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.fieldDescription}>{message('settings.subagentAllowedModelsHint')}</Text>
                {(modelCatalog.data?.groups ?? []).map((providerGroup) => (
                  <View key={providerGroup.id} style={local.providerGroup}>
                    <Text style={local.providerTitle}>{providerGroup.name}</Text>
                    {providerGroup.models.map((mdl) => {
                      const route = { provider: providerGroup.id, model: mdl.id }
                      const checked = allowedSubagentKeys.has(subagentRouteKey(route))
                      return (
                        <Pressable
                          key={mdl.id}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked, disabled: !writable || saving }}
                          disabled={!writable || saving}
                          onPress={() => {
                            const next = toggleAllowedSubagentModel(allowedSubagentRoutes, route)
                            void mutateNamespaces([
                              {
                                ns: 'subagent-model-selection-settings',
                                ops: [{ op: 'set', path: ['allowedModels'], value: next }],
                              },
                            ])
                          }}
                          style={({ pressed }) => [local.modelCheckRow, pressed && styles.pressed]}
                        >
                          <NativeIcon
                            name={checked ? 'check-outline' : 'plus-outline'}
                            size={15}
                            color={checked ? theme.colors.accent : theme.colors.inkTertiary}
                          />
                          <Text numberOfLines={1} style={[local.modelCheckText, checked && local.modelCheckTextActive]}>
                            {mdl.name || mdl.id}
                          </Text>
                        </Pressable>
                      )
                    })}
                  </View>
                ))}
                {!modelCatalog.isPending && (modelCatalog.data?.groups?.length ?? 0) === 0 ? (
                  <Text style={styles.fieldDescription}>{message('settings.subagentAllowedModelsEmpty')}</Text>
                ) : null}
              </View>
            ) : null}
          </>
        ) : null}
        {group === 'web' ? (
          <>
            {webProviders.isError ? (
              <QueryErrorNotice
                text={message('settings.webProvidersFailed')}
                onRetry={() => void webProviders.refetch()}
              />
            ) : null}
            {namespace(settingsData, 'web') !== undefined ? (
              <>
                <SettingsFieldRow
                  label={message('settings.webSearchProvider')}
                  disabled={!writable || saving}
                  value={formatWebProviderLabel(currentSearchProvider, searchProviders)}
                  onPress={() => {
                    const ids = Array.from(
                      new Set([
                        ...searchProviders.map((p) => p.id),
                        ...(currentSearchProvider ? [currentSearchProvider] : []),
                      ]),
                    )
                    setPicker({
                      title: message('settings.webSearchProvider'),
                      value: currentSearchProvider ?? '__auto__',
                      options: [
                        { value: '__auto__', label: message('settings.webProviderAuto') },
                        ...ids.map((id) => ({ value: id, label: formatWebProviderLabel(id, searchProviders) })),
                      ],
                      onSelect: (choice) => {
                        setPicker(undefined)
                        void mutateNamespaces([
                          {
                            ns: 'web',
                            ops: [
                              choice === '__auto__'
                                ? { op: 'unset', path: ['searchProvider'] }
                                : { op: 'set', path: ['searchProvider'], value: choice },
                            ],
                          },
                        ])
                      },
                    })
                  }}
                />
                <SettingsFieldRow
                  label={message('settings.webFetchProvider')}
                  disabled={!writable || saving}
                  value={formatWebProviderLabel(currentFetchProvider, fetchProviders)}
                  onPress={() => {
                    const ids = Array.from(
                      new Set([
                        ...fetchProviders.map((p) => p.id),
                        ...(currentFetchProvider ? [currentFetchProvider] : []),
                      ]),
                    )
                    setPicker({
                      title: message('settings.webFetchProvider'),
                      value: currentFetchProvider ?? '__auto__',
                      options: [
                        { value: '__auto__', label: message('settings.webProviderAuto') },
                        ...ids.map((id) => ({ value: id, label: formatWebProviderLabel(id, fetchProviders) })),
                      ],
                      onSelect: (choice) => {
                        setPicker(undefined)
                        void mutateNamespaces([
                          {
                            ns: 'web',
                            ops: [
                              choice === '__auto__'
                                ? { op: 'unset', path: ['fetchProvider'] }
                                : { op: 'set', path: ['fetchProvider'], value: choice },
                            ],
                          },
                        ])
                      },
                    })
                  }}
                />
              </>
            ) : null}
            {webApiDesc !== undefined
              ? renderNumInput({
                  label: message('settings.webSearchCount'),
                  hint: message('settings.webSearchCountHint'),
                  ns: 'web-deepseek-api',
                  field: 'count',
                  value: webCount,
                  onChange: setWebCount,
                })
              : null}
            {webLegacyDesc !== undefined
              ? renderNumInput({
                  label: message('settings.webLegacyMaxUses'),
                  hint: message('settings.webLegacyMaxUsesHint'),
                  ns: 'web-search-deepseek',
                  field: 'maxUses',
                  value: webMaxUses,
                  onChange: setWebMaxUses,
                })
              : null}
          </>
        ) : null}
        {writable && (group !== 'web' || webApiDesc !== undefined || webLegacyDesc !== undefined) ? (
          <View style={styles.actionButton}>
            <NativeActionButton
              disabled={saving}
              icon="check-outline"
              label={saving ? message('settings.pluginSaving') : message('settings.pluginSave')}
              loading={saving}
              onPress={() => void saveNumberForm()}
              variant="primary"
            />
          </View>
        ) : null}
        {!writable ? <Text style={styles.notice}>{message('settings.readOnlyProvider')}</Text> : null}
        <ChoiceSheet picker={picker} onClose={() => setPicker(undefined)} />
      </ScrollView>
    </>
  )
}

const makeLocalStyles = (theme: AppTheme) =>
  StyleSheet.create({
    backRow: { alignItems: 'center', flexDirection: 'row', gap: 4, paddingTop: 4, paddingBottom: 6 },
    backText: { color: theme.colors.accent, fontSize: 14, fontWeight: '500', lineHeight: 20 },
    inputBlock: {
      borderBottomColor: theme.colors.borderHairline,
      borderBottomWidth: StyleSheet.hairlineWidth,
      gap: 6,
      paddingVertical: 14,
    },
    inputHeader: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    resetLink: { marginLeft: 'auto' },
    resetText: { color: theme.colors.accent, fontSize: 12, lineHeight: 18 },
    allowedSection: {
      borderBottomColor: theme.colors.borderHairline,
      borderBottomWidth: StyleSheet.hairlineWidth,
      gap: 10,
      paddingVertical: 14,
    },
    bulkActions: { flexDirection: 'row', gap: 12, marginLeft: 'auto' },
    providerGroup: { gap: 6, marginTop: 4 },
    providerTitle: { color: theme.colors.inkTertiary, fontSize: 12, fontWeight: '600', lineHeight: 16 },
    modelCheckRow: {
      alignItems: 'center',
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: theme.radius.md,
      flexDirection: 'row',
      gap: 8,
      minHeight: 38,
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
    modelCheckText: { color: theme.colors.ink, flex: 1, fontSize: 13, lineHeight: 18 },
    modelCheckTextActive: { color: theme.colors.accent, fontWeight: '600' },
    numberInput: {
      backgroundColor: theme.colors.surfaceMuted,
      borderColor: theme.colors.border,
      borderRadius: theme.radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      color: theme.colors.ink,
      fontSize: 14,
      minHeight: 40,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
  })
