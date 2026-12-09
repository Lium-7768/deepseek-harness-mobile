import { NativeActionButton } from '@/components/native-action-button'
import { format, t as message } from '@/locale'
import { showSnackbar } from '@/state/snackbar'
import {
  clearDiagnosticEvents,
  formatDiagnosticBundle,
  getDiagnosticEvents,
  subscribeDiagnostics,
} from '@/telemetry/crash-reporter'
import type { AppTheme } from '@/theme'
import { useThemedStyles } from '@/theme/hooks'
import * as Clipboard from 'expo-clipboard'
import { useSyncExternalStore } from 'react'
import { Platform, StyleSheet, Text, View } from 'react-native'
import { makeSettingsStyles } from './settings-styles'

/** Privacy-preserving local crash and API diagnostic ring-buffer inspector. */
export function DiagnosticsSettingsCard(): React.JSX.Element {
  const styles = useThemedStyles(makeSettingsStyles)
  const local = useThemedStyles(makeLocalStyles)
  const events = useSyncExternalStore(subscribeDiagnostics, getDiagnosticEvents, getDiagnosticEvents)
  const latest = events[events.length - 1]

  const copyDiagnostics = async (): Promise<void> => {
    const payload = formatDiagnosticBundle({ platform: Platform.OS })
    await Clipboard.setStringAsync(payload)
    showSnackbar(message('settings.diagnosticsCopied'))
  }

  const clearDiagnostics = (): void => {
    clearDiagnosticEvents()
    showSnackbar(message('settings.diagnosticsCleared'))
  }

  return (
    <View style={[styles.connectionCard, local.card]} testID="settings-diagnostics-card">
      <Text style={styles.cardTitle}>{message('settings.diagnosticsTitle')}</Text>
      <Text style={styles.muted}>{message('settings.diagnosticsHint')}</Text>
      <Text style={local.summaryText}>
        {latest === undefined
          ? message('settings.diagnosticsEmpty')
          : format('settings.diagnosticsCount', {
              count: events.length,
              latest: `${latest.name} (${latest.timestamp.slice(11, 19)})`,
            })}
      </Text>
      <View style={local.actions}>
        <NativeActionButton
          icon="copy-outline"
          label={message('settings.diagnosticsCopy')}
          onPress={() => void copyDiagnostics()}
          testID="diagnostics-copy-button"
          variant="secondary"
        />
        {events.length > 0 ? (
          <NativeActionButton
            icon="trash-outline"
            label={message('settings.diagnosticsClear')}
            onPress={clearDiagnostics}
            testID="diagnostics-clear-button"
            variant="secondary"
          />
        ) : null}
      </View>
    </View>
  )
}

const makeLocalStyles = (theme: AppTheme) =>
  StyleSheet.create({
    card: { gap: 8, marginTop: 14 },
    summaryText: { color: theme.colors.ink, fontSize: 13, lineHeight: 19 },
    actions: { gap: 8, marginTop: 4 },
  })
