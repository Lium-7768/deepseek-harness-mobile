import { type MobileApi } from '@/api/mobile-api'
import { diagnosticReason, jobStatusLabel } from '@/components/native-agent-activity'
import { NativeAnchoredPanel } from '@/components/native-anchored-panel'
import { NativeIcon } from '@/components/native-icon'
import { NativeJobOutputSheet } from '@/components/native-job-output-sheet'
import { format, t as message } from '@/locale'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import type { MobileJobView, MobileSubagentEntry } from '@/types/mobile'
import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'

export function NativeSessionCatalogSheet({
  api,
  jobs,
  onClose,
  onOpenSubagent,
  open,
  sessionId,
  subagents,
}: {
  api?: MobileApi
  jobs: readonly MobileJobView[]
  onClose: () => void
  onOpenSubagent: (entry: Extract<MobileSubagentEntry, { kind: 'child' }>) => void
  open: boolean
  sessionId?: string
  subagents: readonly MobileSubagentEntry[]
}): React.JSX.Element | null {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const [selectedJob, setSelectedJob] = useState<MobileJobView | undefined>(undefined)
  type ChildEntry = Extract<MobileSubagentEntry, { kind: 'child' }>
  const children = subagents.filter((entry): entry is ChildEntry => entry.kind === 'child')
  const diagnostics = subagents.filter((entry) => entry.kind === 'diagnostic')
  const running = children.filter((entry) => entry.activity === 'running').length
  const idle = children.length - running
  const canOpenJob = api !== undefined && sessionId !== undefined
  return (
    <>
      <NativeAnchoredPanel onClose={onClose} open={open}>
        <View style={s.content}>
          <ScrollView contentContainerStyle={s.list} style={s.scroll}>
            {children.length === 0 && diagnostics.length === 0 ? null : (
              <View style={s.section}>
                <View style={s.sectionHead}>
                  <NativeIcon name="users-outline" size={16} color={theme.colors.inkMuted} />
                  <Text style={s.sectionTitle}>{message('activity.subagents')}</Text>
                  <Text style={s.sectionMeta}>
                    {[running > 0 ? format('conversation.catalogRunning', { count: running }) : undefined]
                      .concat(idle > 0 ? [format('conversation.catalogDone', { count: idle })] : [])
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                {children.map((entry) => (
                  <Pressable
                    accessibilityLabel={format('activity.openSubagent', { name: entry.label ?? entry.id })}
                    accessibilityRole="button"
                    key={entry.id}
                    onPress={() => {
                      onClose()
                      onOpenSubagent(entry)
                    }}
                    style={({ pressed }) => [s.row, pressed && s.pressed]}
                  >
                    <View style={[s.dot, entry.activity === 'running' ? s.dotLive : null]} />
                    <View style={s.rowText}>
                      <Text numberOfLines={1} style={s.label}>
                        {entry.label ?? entry.id}
                      </Text>
                      <Text numberOfLines={1} style={s.meta}>
                        {[
                          entry.label === undefined || UUID.test(entry.id) ? undefined : entry.id,
                          entry.mode === 'continuable'
                            ? message('activity.subagentContinuable')
                            : message('activity.subagentOneShot'),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                    </View>
                    <NativeIcon name="chevron-right-outline" size={16} color={theme.colors.inkFaint} />
                  </Pressable>
                ))}
                {diagnostics.map((entry) => (
                  <View key={entry.id} style={s.row}>
                    <NativeIcon name="warning-outline" size={14} color={theme.colors.warningText} />
                    <Text numberOfLines={2} style={[s.meta, s.diagnostic]}>
                      {format('activity.subagentDiagnostic', {
                        name: entry.id,
                        reason: diagnosticReason(entry.reason),
                      })}
                    </Text>
                  </View>
                ))}
              </View>
            )}
            {jobs.length === 0 ? null : (
              <View style={s.section}>
                <View style={s.sectionHead}>
                  <NativeIcon name="queue-outline" size={16} color={theme.colors.inkMuted} />
                  <Text style={s.sectionTitle}>{message('conversation.jobsTitle')}</Text>
                  <Text style={s.sectionMeta}>{format('conversation.catalogJobs', { count: jobs.length })}</Text>
                </View>
                {jobs.map((job) => (
                  <Pressable
                    accessibilityRole={canOpenJob ? 'button' : undefined}
                    disabled={!canOpenJob}
                    key={job.id}
                    onPress={() => {
                      onClose()
                      setSelectedJob(job)
                    }}
                    style={({ pressed }) => [s.row, canOpenJob && pressed && s.pressed]}
                  >
                    <View style={[s.dot, isRunning(job.status) ? s.dotLive : null]} />
                    <View style={s.rowText}>
                      <Text numberOfLines={1} style={s.label}>
                        {job.label}
                      </Text>
                    </View>
                    <Text style={[s.status, isRunning(job.status) && s.statusLive]}>{jobStatusLabel(job.status)}</Text>
                    {canOpenJob ? (
                      <NativeIcon name="chevron-right-outline" size={15} color={theme.colors.inkFaint} />
                    ) : null}
                  </Pressable>
                ))}
              </View>
            )}
          </ScrollView>
        </View>
      </NativeAnchoredPanel>
      {canOpenJob ? (
        <NativeJobOutputSheet
          api={api}
          job={selectedJob}
          onClose={() => setSelectedJob(undefined)}
          sessionId={sessionId}
        />
      ) : null}
    </>
  )
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function isRunning(status: string): boolean {
  return status === 'running' || status === 'queued'
}

const makeStyles = (theme: AppTheme) =>
  StyleSheet.create({
    content: { padding: 12 },
    scroll: { maxHeight: 420 },
    list: { gap: 14 },
    section: { gap: 2 },
    sectionHead: { alignItems: 'center', flexDirection: 'row', gap: 6, paddingBottom: 4 },
    sectionTitle: { color: theme.colors.ink, flexShrink: 0, fontSize: 13, fontWeight: '600', lineHeight: 20 },
    sectionMeta: { color: theme.colors.inkMuted, flexShrink: 1, fontSize: 12, lineHeight: 20, marginLeft: 'auto' },
    row: { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 40, paddingVertical: 6 },
    dot: { backgroundColor: theme.colors.inkFaint, borderRadius: 3, height: 6, width: 6 },
    dotLive: { backgroundColor: theme.colors.success },
    rowText: { flex: 1, gap: 1, minWidth: 0 },
    label: { color: theme.colors.ink, fontSize: 14, lineHeight: 20 },
    meta: { color: theme.colors.inkTertiary, fontSize: 11, lineHeight: 16 },
    diagnostic: { flex: 1 },
    status: { color: theme.colors.inkMuted, flexShrink: 0, fontSize: 12, lineHeight: 20 },
    statusLive: { color: theme.colors.success },
    pressed: { opacity: 0.55 },
  })
