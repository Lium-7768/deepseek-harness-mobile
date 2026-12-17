import { tapFeedback } from '@/components/haptics'
import { NativeIcon } from '@/components/native-icon'
import { sessionDisplayTitle } from '@/components/session-drawer-logic'
import { format, t as message } from '@/locale'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import type { MobileWorkspace, SessionSummary } from '@/types/mobile'
import { useMemo } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'

export interface DrawerAttentionItem {
  readonly pendingInteractions: number
  readonly running: boolean
  readonly sessionId: string
  readonly title: string
  readonly updatedAt: number
  readonly workspaceLabel?: string
}

function workspaceBaseName(rawPath: string): string {
  const trimmed = rawPath.replace(/[\\/]+$/, '')
  const slash = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
  return slash >= 0 ? trimmed.slice(slash + 1) : trimmed
}

export function buildDrawerAttentionItems({
  archivedSessionIds,
  runningSubagents,
  sessions,
  workspaces,
}: {
  readonly archivedSessionIds: ReadonlySet<string>
  readonly runningSubagents: ReadonlyMap<string, number>
  readonly sessions: readonly SessionSummary[]
  readonly workspaces: readonly MobileWorkspace[]
}): DrawerAttentionItem[] {
  const workspaceBySession = new Map<string, string>()
  for (const ws of workspaces) {
    const label = ws.title.trim() || (ws.path ? workspaceBaseName(ws.path) : '')
    for (const sid of ws.sessionIds) {
      if (label) workspaceBySession.set(sid, label)
    }
  }

  const items: DrawerAttentionItem[] = []
  for (const session of sessions) {
    if (archivedSessionIds.has(session.sessionId)) continue
    const pendingInteractions = session.pendingInteractions ?? 0
    const running = session.running === true || (runningSubagents.get(session.sessionId) ?? 0) > 0
    if (pendingInteractions <= 0 && !running) continue
    const rawWsDir = typeof session.workspaceDir === 'string' ? session.workspaceDir : undefined
    const wsLabel = workspaceBySession.get(session.sessionId) ?? (rawWsDir ? workspaceBaseName(rawWsDir) : undefined)
    const parsedTime =
      typeof session.updatedAt === 'number' && Number.isFinite(session.updatedAt) ? session.updatedAt : 0
    items.push({
      pendingInteractions,
      running,
      sessionId: session.sessionId,
      title: sessionDisplayTitle(session),
      updatedAt: Number.isFinite(parsedTime) ? parsedTime : 0,
      ...(wsLabel ? { workspaceLabel: wsLabel } : {}),
    })
  }

  items.sort((a, b) => {
    const aHasPending = a.pendingInteractions > 0 ? 1 : 0
    const bHasPending = b.pendingInteractions > 0 ? 1 : 0
    if (aHasPending !== bHasPending) return bHasPending - aHasPending
    return b.updatedAt - a.updatedAt
  })

  return items.slice(0, 10)
}

export function NativeDrawerAttentionStrip({
  archivedSessionIds,
  currentSessionId,
  onOpenSession,
  runningSubagents,
  sessions,
  workspaces,
}: {
  readonly archivedSessionIds: ReadonlySet<string>
  readonly currentSessionId: string | undefined
  readonly onOpenSession: (sessionId: string) => void
  readonly runningSubagents: ReadonlyMap<string, number>
  readonly sessions: readonly SessionSummary[]
  readonly workspaces: readonly MobileWorkspace[]
}): React.JSX.Element | null {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const items = useMemo(
    () => buildDrawerAttentionItems({ archivedSessionIds, runningSubagents, sessions, workspaces }),
    [archivedSessionIds, runningSubagents, sessions, workspaces],
  )
  if (items.length === 0) return null

  return (
    <View style={s.container}>
      <View style={s.header}>
        <Text style={s.sectionLabel}>{message('drawer.attentionSection')}</Text>
        <Text style={s.sectionCount}>{String(items.length)}</Text>
      </View>
      <ScrollView contentContainerStyle={s.rail} horizontal showsHorizontalScrollIndicator={false}>
        {items.map((item) => {
          const hasPending = item.pendingInteractions > 0
          const active = item.sessionId === currentSessionId
          const statusText = hasPending
            ? format('drawer.attentionPendingBadge', { count: item.pendingInteractions })
            : message('drawer.attentionRunningBadge')
          return (
            <Pressable
              key={item.sessionId}
              accessibilityLabel={format('drawer.attentionOpenSession', { title: item.title, status: statusText })}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => {
                tapFeedback()
                onOpenSession(item.sessionId)
              }}
              style={({ pressed }) => [
                s.card,
                hasPending ? s.cardWarning : s.cardRunning,
                active && s.cardSelected,
                pressed && s.pressed,
              ]}
            >
              <View style={s.badgeRow}>
                <NativeIcon
                  color={hasPending ? theme.colors.warningText : theme.colors.accentText}
                  name={hasPending ? 'shield-outline' : 'play-outline'}
                  size={12}
                />
                <Text numberOfLines={1} style={[s.badgeText, hasPending ? s.badgeTextWarning : s.badgeTextRunning]}>
                  {statusText}
                </Text>
              </View>
              <Text numberOfLines={1} style={s.title}>
                {item.title}
              </Text>
              {item.workspaceLabel ? (
                <Text numberOfLines={1} style={s.workspace}>
                  {item.workspaceLabel}
                </Text>
              ) : null}
            </Pressable>
          )
        })}
      </ScrollView>
    </View>
  )
}

const makeStyles = (theme: AppTheme) =>
  StyleSheet.create({
    container: {
      borderBottomColor: theme.colors.borderHairline,
      borderBottomWidth: StyleSheet.hairlineWidth,
      gap: 6,
      marginBottom: 6,
      paddingBottom: 10,
      paddingTop: 4,
    },
    header: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 6,
      paddingHorizontal: 12,
    },
    sectionLabel: { color: theme.colors.inkTertiary, fontSize: 11, fontWeight: '600', lineHeight: 15 },
    sectionCount: {
      color: theme.colors.inkFaint,
      fontSize: 11,
      fontVariant: ['tabular-nums'],
      lineHeight: 15,
    },
    rail: { gap: 8, paddingHorizontal: 12 },
    card: {
      borderRadius: theme.radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      gap: 3,
      maxWidth: 184,
      minWidth: 136,
      paddingHorizontal: 10,
      paddingVertical: 8,
    },
    cardWarning: {
      backgroundColor: theme.colors.warningSoft,
      borderColor: theme.colors.warning,
    },
    cardRunning: {
      backgroundColor: theme.colors.surfaceMuted,
      borderColor: theme.colors.border,
    },
    cardSelected: {
      borderColor: theme.colors.accent,
      borderWidth: 1,
    },
    badgeRow: { alignItems: 'center', flexDirection: 'row', gap: 4 },
    badgeText: { fontSize: 11, fontWeight: '600', lineHeight: 15 },
    badgeTextWarning: { color: theme.colors.warningText },
    badgeTextRunning: { color: theme.colors.accentText },
    title: { color: theme.colors.ink, fontSize: 13, fontWeight: '500', lineHeight: 18 },
    workspace: { color: theme.colors.inkTertiary, fontSize: 11, lineHeight: 15 },
    pressed: { opacity: 0.65 },
  })
