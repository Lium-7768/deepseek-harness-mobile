import { t as message } from '@/locale'
import { recordCrashEvent } from '@/telemetry/crash-reporter'
import type { AppTheme } from '@/theme'
import { useThemedStyles } from '@/theme/hooks'
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { NativeActionButton } from './native-action-button'

export interface SurfaceErrorBoundaryProps {
  readonly children?: ReactNode
  /** Resets the error state automatically whenever this scope key changes (e.g. `sessionId` or `file.path`). */
  readonly resetKey?: string | undefined
  /** Optional secondary dismiss action for sheets/modals so users can close a failing preview cleanly. */
  readonly onDismiss?: (() => void) | undefined
}

interface SurfaceErrorBoundaryState {
  readonly error: Error | null
}

/**
 * Isolates render-phase failures inside a single conversation viewport or modal sheet
 * so a malformed card or preview never tears down the root navigation drawer.
 */
export class SurfaceErrorBoundary extends Component<SurfaceErrorBoundaryProps, SurfaceErrorBoundaryState> {
  state: SurfaceErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): SurfaceErrorBoundaryState {
    return { error }
  }

  componentDidUpdate(prevProps: SurfaceErrorBoundaryProps): void {
    if (this.state.error !== null && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null })
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    recordCrashEvent(error, info.componentStack)
  }

  private retry = (): void => {
    this.setState({ error: null })
  }

  render(): ReactNode {
    if (this.state.error === null) return this.props.children
    return <SurfaceCrashCard onDismiss={this.props.onDismiss} onRetry={this.retry} />
  }
}

function SurfaceCrashCard({
  onDismiss,
  onRetry,
}: {
  onDismiss?: (() => void) | undefined
  onRetry: () => void
}): React.JSX.Element {
  const s = useThemedStyles(makeStyles)
  return (
    <View style={s.card}>
      <Text accessibilityRole="alert" style={s.title}>
        {message('errors.surfaceCrashTitle')}
      </Text>
      <Text style={s.body}>{message('errors.surfaceCrashBody')}</Text>
      <View style={s.actions}>
        <NativeActionButton icon="refresh-outline" label={message('common.reload')} onPress={onRetry} />
        {onDismiss ? (
          <NativeActionButton
            icon="close-outline"
            label={message('common.close')}
            onPress={onDismiss}
            variant="secondary"
          />
        ) : null}
      </View>
    </View>
  )
}

const makeStyles = (theme: AppTheme) =>
  StyleSheet.create({
    card: {
      alignItems: 'center',
      backgroundColor: theme.colors.surface,
      borderColor: theme.colors.border,
      borderRadius: theme.radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      flex: 1,
      gap: 12,
      justifyContent: 'center',
      margin: 16,
      padding: 24,
    },
    title: { color: theme.colors.ink, fontSize: 15, fontWeight: '600', lineHeight: 22 },
    body: { color: theme.colors.inkMuted, fontSize: 13, lineHeight: 20, maxWidth: 320, textAlign: 'center' },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center', marginTop: 4 },
  })
