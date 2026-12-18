import { NativeKeyboardAvoidingView } from '@/components/native-keyboard-avoiding-view'
import { MobileApi, mobileErrorMessage } from '@/api/mobile-api'
import { submitSessionInput } from '@/components/command-submit-logic'
import { showSnackbar } from '@/state/snackbar'
import { queryKeys } from '@/api/query-keys'
import { sessionEventsOptions, sessionPreviewOptions } from '@/api/session-query-options'
import { NativeBrandMark } from '@/components/native-brand-mark'
import { NativeIcon } from '@/components/native-icon'
import { NativeEmptyState } from '@/components/native-empty-state'
import { NativeMenuPanel } from '@/components/native-menu-panel'
import { requireClient, withErrorContext } from '@/components/route-params'
import { agentPresetLabel, agentPresetName, readPermissionSelect } from '@/components/session-composer-logic'
import {
  selectedSessionTarget,
  sessionDisplayTitle,
  workspaceForSession,
  workspaceLabel,
} from '@/components/session-drawer-logic'
import { useSessionSelections } from '@/hooks/use-session-selections'
import { NativeWorkspaceOverviewCards } from '@/components/native-workspace-overview-cards'
import { WorkspaceComposer } from '@/components/workspace-composer'
import { ErrorNotice } from '@/components/session-screen-state'
import { WorkspaceShell } from '@/components/workspace-shell'
import { workspaceKeyboardVerticalOffset } from '@/components/workspace-shell-logic'
import { format, t as message } from '@/locale'
import { requestCompletionPermission } from '@/state/completion-notices'
import { useConnectionStore } from '@/state/connection'
import { useSessionSelectionStore } from '@/state/session-selection'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import { MONOSPACE_FONT } from '@/theme/platform'
import type { MobileAgentPresetEntry, MobilePromptContent, SessionEventsPayload } from '@/types/mobile'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { router, useNavigation } from 'expo-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Alert, ScrollView, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

export default function WorkspaceScreen(): React.JSX.Element {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const navigation = useNavigation<{ openDrawer: () => void }>()
  const insets = useSafeAreaInsets()
  const connection = useConnectionStore((state) => state.connection)
  const queryClient = useQueryClient()
  const client = useMemo(() => (connection === undefined ? undefined : new MobileApi(connection)), [connection])
  const selectedSessionId = useSessionSelectionStore((state) => state.selectedSessionId)
  const clearSelection = useSessionSelectionStore((state) => state.clearSelection)
  const restoreSelection = useSessionSelectionStore((state) => state.restoreSelection)
  const restoredConnectionKey = useRef<string | undefined>(undefined)
  const sessions = useQuery({
    queryKey: queryKeys.sessionList(connection?.gatewayUrl, connection?.deviceId),
    enabled: Boolean(connection),
    queryFn: ({ signal }) => requireClient(client, message('workspace.connectFirst')).withSignal(signal).listSessions(),
  })
  const selectedSession = selectedSessionTarget(sessions.data?.items ?? [], selectedSessionId)
  const selectedSessionModels = useQuery({
    queryKey: queryKeys.sessionModels(connection?.gatewayUrl, connection?.deviceId, selectedSession?.sessionId),
    enabled: selectedSession !== undefined && client !== undefined,
    queryFn: ({ signal }) =>
      requireClient(client, message('workspace.connectFirst'))
        .withSignal(signal)
        .sessionModels(requireSelectedSessionId(selectedSession)),
  })
  const selectedSessionHistory = useQuery(sessionPreviewOptions(client, selectedSession?.sessionId))
  const presets = useQuery({
    queryKey: queryKeys.agentPresets(connection?.gatewayUrl, connection?.deviceId),
    enabled: client !== undefined,
    staleTime: 5 * 60_000,
    queryFn: ({ signal }) => requireClient(client, message('workspace.connectFirst')).withSignal(signal).agentPresets(),
  })
  const selectedSessionEvents = useQuery(sessionEventsOptions(queryClient, client, selectedSession?.sessionId))
  const selections = useSessionSelections({
    client,
    sessionId: selectedSession?.sessionId,
    permissions: readPermissionSelect(selectedSessionHistory.data?.projections?.values.permissions),
    model: selectedSessionModels.data?.current,
    agentPreset: selectedSession?.agentPreset,
    eventsError: selectedSessionEvents.isError || selectedSessionHistory.isError,
    eventsPending: selectedSessionEvents.isPending || selectedSessionHistory.isPending,
    eventsStale: selectedSessionEvents.isStale,
    status: selectedSession?.running ? 'running' : selectedSessionEvents.data?.status,
    unavailable: !connection || sessions.isError || selectedSession === undefined,
  })
  const selectedWorkspace = workspaceForSession(sessions.data?.workspaces ?? [], selectedSession?.sessionId)
  const workspaceTitle =
    selectedWorkspace === undefined ? message('workspace.sectionTitle') : workspaceLabel(selectedWorkspace)
  useEffect(() => {
    if (connection === undefined) {
      restoredConnectionKey.current = undefined
      void clearSelection()
    }
  }, [clearSelection, connection])
  useEffect(() => {
    if (connection === undefined || sessions.data === undefined) return
    const connectionKey = `${connection.gatewayUrl}:${connection.deviceId}`
    if (restoredConnectionKey.current === connectionKey) return
    restoredConnectionKey.current = connectionKey
    void restoreSelection(
      connection,
      sessions.data.items.map((item) => item.sessionId),
    )
  }, [connection, restoreSelection, sessions.data])
  useEffect(() => {
    if (
      connection !== undefined &&
      sessions.data !== undefined &&
      selectedSessionId !== undefined &&
      selectedSession === undefined
    ) {
      void clearSelection()
    }
  }, [clearSelection, connection, selectedSession, selectedSessionId, sessions.data])

  const createSession = async (): Promise<void> => {
    if (!connection) return
    try {
      const created = await new MobileApi(connection).createSession()
      await queryClient.invalidateQueries({
        queryKey: queryKeys.sessionList(connection.gatewayUrl, connection.deviceId),
      })
      router.push({ pathname: '/session/[sessionId]', params: { sessionId: created.sessionId } })
    } catch (error) {
      Alert.alert(message('workspace.newSessionFailedTitle'), mobileErrorMessage(error, message('common.retry')))
    }
  }
  const sendMutation = useMutation({
    mutationFn: async ({
      content,
      targetConnection,
      targetSessionId,
    }: {
      content: MobilePromptContent
      targetConnection: NonNullable<typeof connection>
      targetSessionId: string
    }) => {
      const outcome = await submitSessionInput(new MobileApi(targetConnection), targetSessionId, content)
      return { outcome, targetSessionId }
    },
    onSuccess: ({ outcome, targetSessionId }) => {
      if (outcome.kind === 'command') {
        if (outcome.text && outcome.text.trim()) showSnackbar(outcome.text.trim())
      } else {
        void requestCompletionPermission()
        queryClient.setQueryData<SessionEventsPayload>(queryKeys.sessionEvents(targetSessionId), (current) => ({
          ...current,
          since: current?.since ?? 0,
          items: current?.items ?? [],
          status: 'running',
        }))
      }
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.sessionHistory(targetSessionId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.sessionEvents(targetSessionId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.sessionModels(targetSessionId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.sessionGoal(targetSessionId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.sessionQueue(targetSessionId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.sessionJobs(targetSessionId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.sessionList() }),
      ])
      router.push({ pathname: '/session/[sessionId]', params: { sessionId: targetSessionId } })
    },
    onError: (error) =>
      Alert.alert(
        message('conversation.sendFailedTitle'),
        withErrorContext(message('conversation.sendFailedBody'), error),
      ),
  })
  const send = async (content: MobilePromptContent): Promise<void> => {
    if (selectedSession === undefined || !connection) {
      Alert.alert(message('workspace.pickSession'), message('workspace.pickSessionFirst'))
      throw new Error(message('workspace.pickSessionFirst'))
    }
    await sendMutation.mutateAsync({
      content,
      targetConnection: connection,
      targetSessionId: selectedSession.sessionId,
    })
  }

  return (
    <WorkspaceShell
      title={workspaceTitle}
      titleLeading={<NativeIcon name="folder-open" size={21} color={theme.colors.ink} />}
    >
      <NativeKeyboardAvoidingView
        keyboardVerticalOffset={workspaceKeyboardVerticalOffset(insets.top, false)}
        style={s.canvas}
      >
        <ScrollView
          contentContainerStyle={[s.startScroll, { paddingBottom: Math.max(24, insets.bottom + 16) }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          {sessions.isError ? (
            // Without this the composer just sits disabled with no reason on screen.
            <ErrorNotice
              text={format('workspace.loadFailed', {
                reason: mobileErrorMessage(sessions.error, message('common.retry')),
              })}
              onRetry={() => void sessions.refetch()}
            />
          ) : null}
          {sessions.isPending ? <NativeEmptyState icon="refresh-outline" title={message('common.loading')} /> : null}
          {sessions.data !== undefined && sessions.data.items.length === 0 ? (
            <NativeEmptyState
              action={{
                icon: 'new-chat-outline',
                label: message('workspace.newSession'),
                onPress: () => void createSession(),
              }}
              description={message('workspace.noSessionsDetail')}
              icon="new-chat-outline"
              title={message('workspace.noSessions')}
            />
          ) : null}
          <View style={[s.startPanel, (sessions.isPending || sessions.data?.items.length === 0) && s.hidden]}>
            <View style={s.summary}>
              {/* The hero is the empty state's identity. Once a session is open the
              surface already names it in the control below, so the 32pt brand row
              collapses to one line and gives the space back to the draft. */}
              {selectedSession === undefined ? (
                <View style={s.hero}>
                  <NativeBrandMark size={34} />
                  <View style={s.heroLine}>
                    <Text style={s.heroTitle}>{message('workspace.heroTitle')}</Text>
                    <Text style={s.previewBadge}>{message('workspace.heroPreview')}</Text>
                  </View>
                </View>
              ) : null}
              {/* `FQzohq_heroWorkspaceRow`: the workspace/session control and the mode
              control sit on one 28pt row with 8pt radius, not under a label. */}
              <View style={s.controls}>
                <Pressable
                  android_ripple={{ borderless: false }}
                  accessibilityRole="button"
                  accessibilityLabel={
                    selectedSession === undefined
                      ? message('workspace.pickSession')
                      : format('workspace.currentSessionNamed', { title: sessionDisplayTitle(selectedSession) })
                  }
                  onPress={() => navigation.openDrawer()}
                  style={({ pressed }) => [s.control, pressed && s.pressed]}
                >
                  {/* It opens the drawer, not a menu: the glyph says so and the row
                      no longer promises a dropdown. */}
                  <NativeIcon name="panel-left-outline" size={16} color={theme.colors.inkMuted} />
                  <Text numberOfLines={1} style={s.controlText}>
                    {selectedSession === undefined
                      ? message('workspace.pickSession')
                      : sessionDisplayTitle(selectedSession)}
                  </Text>
                </Pressable>
                <ModeTrigger
                  agentPreset={selectedSession?.agentPreset}
                  disabled={!connection || selectedSession === undefined || selections.pending}
                  onSelect={selections.selectPreset}
                  presets={presets.data?.presets ?? []}
                  sessionId={selectedSession?.sessionId}
                />
              </View>
            </View>
            <WorkspaceComposer
              key={selectedSession?.sessionId ?? 'workspace'}
              variant="hero"
              agentPreset={selectedSession?.agentPreset}
              model={selectedSessionModels.data?.current}
              placeholder={message('composer.heroPlaceholder')}
              onSend={send}
              onSelectModel={selections.selectModel}
              onSelectPermission={selections.selectPermission}
              modelCatalog={selectedSessionModels.data}
              modelCatalogError={selectedSessionModels.isError}
              modelCatalogLoading={selectedSessionModels.isPending}
              onRetryModels={() => selectedSessionModels.refetch()}
              selectionPending={selections.pending}
              permissionLocked={selections.permissionLocked}
              permissions={readPermissionSelect(selectedSessionHistory.data?.projections?.values.permissions)}
              sessionId={selectedSession?.sessionId}
              sending={sendMutation.isPending}
              disabled={!connection || sessions.isPending || sessions.isError || selectedSession === undefined}
            />
            <NativeWorkspaceOverviewCards
              onOpenSession={(targetId) =>
                router.push({ pathname: '/session/[sessionId]', params: { sessionId: targetId } })
              }
              payload={sessions.data}
            />
          </View>
        </ScrollView>
      </NativeKeyboardAvoidingView>
    </WorkspaceShell>
  )
}

/**
 * Renders the workspace's Agent-preset trigger and its picker.
 *
 * The composer owns the same picker inside a session; this copy serves the
 * workspace surface, which commits the preset before any session exists. Both
 * open `NativeMenuPanel`, so one control shape covers the whole app.
 *
 * @param props - Current preset, availability, and the commit callback.
 * @returns The trigger, and its picker while open.
 */
function ModeTrigger({
  agentPreset,
  disabled,
  onSelect,
  presets,
  sessionId,
}: {
  agentPreset: string | undefined
  disabled: boolean
  onSelect: (agentPreset: string) => void
  presets: MobileAgentPresetEntry[]
  sessionId: string | undefined
}): React.JSX.Element {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const label = agentPresetLabel(agentPreset)
  const [open, setOpen] = useState(false)
  return (
    <>
      <Pressable
        android_ripple={{ borderless: false }}
        accessibilityRole="button"
        accessibilityLabel={
          sessionId === undefined
            ? format('workspace.presetModeTrigger', { label })
            : format('workspace.selectMode', { label })
        }
        accessibilityState={{ disabled, expanded: open }}
        disabled={disabled}
        hitSlop={{ top: 8, bottom: 8 }}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [s.modeControl, disabled && s.disabledControl, pressed && s.pressed]}
      >
        <NativeIcon name="agent-preset-outline" size={16} color={theme.colors.inkMuted} />
        <Text numberOfLines={1} style={s.controlText}>
          {label}
        </Text>
        <NativeIcon name="chevron-down-outline" size={17} color={theme.colors.inkMuted} />
      </Pressable>
      <NativeMenuPanel
        groups={[
          {
            options: presets
              .filter((preset) => preset.broken === undefined)
              .map((preset) => ({
                description: preset.description?.trim() || undefined,
                icon: 'agent-preset-outline' as const,
                label: agentPresetName(preset),
                selected: preset.id === (agentPreset ?? 'standard'),
                value: preset.id,
              })),
          },
        ]}
        onClose={() => setOpen(false)}
        onSelect={(value) => onSelect(value)}
        open={open}
        title={message('mode.selectTitle')}
      />
    </>
  )
}

function requireSelectedSessionId(session: ReturnType<typeof selectedSessionTarget>): string {
  if (session === undefined) throw new Error(message('workspace.pickDesktopSession'))
  return session.sessionId
}

const makeStyles = (theme: AppTheme) =>
  StyleSheet.create({
    canvas: { flex: 1 },
    startScroll: { flexGrow: 1, justifyContent: 'center', paddingVertical: 24 },
    // `--dsh-composer-card-max-width` is clamp(680..880) + 32 = 912, the same column the
    // composer caps at; a narrower panel here would make the hero and its composer
    // disagree about where the column ends.
    startPanel: { alignSelf: 'center', width: '100%', maxWidth: 912, gap: 12, paddingBottom: 24 },
    hidden: { display: 'none' },
    // `FQzohq_composerStack`: 16pt between the identity block and the composer.
    summary: { gap: 16, paddingTop: 16 },
    // The desktop's new-session hero: 34px brand mark, 26px/500 centered headline,
    // and the preview badge on one row (ui-conversation EmptyHero / HeroShell).
    hero: {
      alignItems: 'center',
      flexDirection: 'row',
      flexWrap: 'wrap',
      columnGap: 10,
      justifyContent: 'center',
      minHeight: 32,
      paddingHorizontal: 24,
      rowGap: 12,
    },
    heroLine: {
      flexWrap: 'wrap',
      rowGap: 4,
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'row',
      flexShrink: 1,
      columnGap: 7,
    },
    heroTitle: {
      flexShrink: 1,
      color: theme.colors.ink,
      fontSize: theme.typography.hero,
      fontWeight: '500',
      letterSpacing: 0,
      lineHeight: 32,
    },
    previewBadge: {
      alignSelf: 'flex-start',
      backgroundColor: theme.colors.accentSoft,
      borderColor: theme.colors.interactiveHover,
      borderRadius: theme.radius.pill,
      borderWidth: StyleSheet.hairlineWidth,
      color: theme.colors.accentSoftText,
      fontFamily: MONOSPACE_FONT,
      fontSize: 12,
      fontWeight: '500',
      lineHeight: 18,
      marginTop: 2,
      overflow: 'hidden',
      paddingHorizontal: 7,
      paddingTop: 1,
    },
    // `FQzohq_heroWorkspaceRow`: pills, not fields, 28pt tall at 13/500.
    controls: {
      alignItems: 'center',
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 4,
      paddingLeft: 24,
      paddingRight: 16,
    },
    // `_wOI4G_workspace`: an 8pt-radius ghost button, 28pt tall, padded 0 8.
    control: {
      alignItems: 'center',
      borderRadius: theme.radius.sm,
      flexDirection: 'row',
      gap: 4,
      maxWidth: '62%',
      minHeight: 36,
      paddingHorizontal: 8,
    },
    // `T_XHFG_seat`: the same ghost shape as the workspace button beside it.
    modeControl: {
      alignItems: 'center',
      borderRadius: theme.radius.sm,
      flexDirection: 'row',
      gap: 4,
      minHeight: 36,
      flexShrink: 1,
      maxWidth: '100%',
      paddingHorizontal: 8,
    },
    disabledControl: { opacity: 0.5 },
    controlText: { color: theme.colors.ink, flexShrink: 1, fontSize: 13, fontWeight: '500', lineHeight: 20 },
    pressed: { opacity: 0.62 },
  })
