import { sessionDisplayTitle, workspaceForSession, workspaceLabel } from '@/components/session-drawer-logic'
import { NativeIcon } from '@/components/native-icon'
import { buildWorkspaceHomeOverview } from '@/features/workspace/workspace-home-logic'
import { format, t as message } from '@/locale'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import type { SessionListPayload, SessionSummary } from '@/types/mobile'
import { useMemo } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

/**
 * Quick-resume cards below the Workspace hero composer surfacing pending approvals, running turns, and recent sessions.
 */
export function NativeWorkspaceOverviewCards({
  onOpenSession,
  payload,
}: {
  readonly onOpenSession: (sessionId: string) => void
  readonly payload: SessionListPayload | undefined
}): React.JSX.Element | null {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const { attentionSessions, recentSessions } = useMemo(() => buildWorkspaceHomeOverview(payload, 3), [payload])

  if (attentionSessions.length === 0 && recentSessions.length === 0) return null
  const workspaces = payload?.workspaces ?? []

  const renderRow = (session: SessionSummary, attention: boolean) => {
    const ws = workspaceForSession(workspaces, session.sessionId)
    const pendingCount = session.pendingInteractions ?? 0
    return (
      <Pressable
        key={session.sessionId}
        accessibilityRole="button"
        onPress={() => onOpenSession(session.sessionId)}
        style={({ pressed }) => [s.card, attention && s.cardAttention, pressed && s.pressed]}
      >
        <View style={s.cardMain}>
          <Text numberOfLines={1} style={s.cardTitle}>
            {sessionDisplayTitle(session)}
          </Text>
          {ws !== undefined ? (
            <Text numberOfLines={1} style={s.cardMeta}>
              {workspaceLabel(ws)}
            </Text>
          ) : null}
        </View>
        {pendingCount > 0 ? (
          <View style={s.pendingBadge}>
            <Text style={s.pendingBadgeText}>{format('workspace.recentPendingBadge', { count: pendingCount })}</Text>
          </View>
        ) : session.running ? (
          <View style={s.runningBadge}>
            <Text style={s.runningBadgeText}>{message('workspace.recentRunningBadge')}</Text>
          </View>
        ) : (
          <View style={s.openTrail}>
            <Text style={s.openText}>{message('workspace.recentOpenSession')}</Text>
            <NativeIcon color={theme.colors.inkFaint} name="chevron-right-outline" size={14} />
          </View>
        )}
      </Pressable>
    )
  }

  return (
    <View style={s.root}>
      {attentionSessions.length > 0 ? (
        <View style={s.section}>
          <Text style={s.sectionTitle}>{message('workspace.attentionSectionTitle')}</Text>
          {attentionSessions.map((item) => renderRow(item, true))}
        </View>
      ) : null}
      {recentSessions.length > 0 ? (
        <View style={s.section}>
          <Text style={s.sectionTitle}>{message('workspace.recentSectionTitle')}</Text>
          {recentSessions.map((item) => renderRow(item, false))}
        </View>
      ) : null}
    </View>
  )
}

const makeStyles = (theme: AppTheme) =>
  StyleSheet.create({
    root: { gap: 14, marginTop: 4, paddingHorizontal: 16 },
    section: { gap: 6 },
    sectionTitle: {
      color: theme.colors.inkTertiary,
      fontSize: 12,
      fontWeight: '600',
      lineHeight: 16,
      paddingHorizontal: 4,
    },
    card: {
      alignItems: 'center',
      backgroundColor: theme.colors.surfaceRaised,
      borderColor: theme.colors.borderHairline,
      borderRadius: theme.radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      gap: 10,
      minHeight: 46,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    cardAttention: { borderColor: theme.colors.border },
    cardMain: { flex: 1, gap: 2, minWidth: 0 },
    cardTitle: { color: theme.colors.ink, fontSize: 14, fontWeight: '500', lineHeight: 20 },
    cardMeta: { color: theme.colors.inkTertiary, fontSize: 11, lineHeight: 15 },
    pendingBadge: {
      backgroundColor: theme.colors.warningSoft,
      borderRadius: theme.radius.pill,
      paddingHorizontal: 8,
      paddingVertical: 3,
    },
    pendingBadgeText: { color: theme.colors.warningText, fontSize: 11, fontWeight: '600', lineHeight: 15 },
    runningBadge: {
      backgroundColor: theme.colors.accentSoft,
      borderRadius: theme.radius.pill,
      paddingHorizontal: 8,
      paddingVertical: 3,
    },
    runningBadgeText: { color: theme.colors.accentText, fontSize: 11, fontWeight: '600', lineHeight: 15 },
    openTrail: { alignItems: 'center', flexDirection: 'row', gap: 2 },
    openText: { color: theme.colors.inkMuted, fontSize: 12, lineHeight: 16 },
    pressed: { opacity: 0.65 },
  })
