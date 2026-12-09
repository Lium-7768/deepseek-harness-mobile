import { NativeIcon } from '@/components/native-icon'
import { format, t as message } from '@/locale'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import { MONOSPACE_FONT } from '@/theme/platform'
import type { MobileScheduleDeliveryRecord } from '@/types/mobile'
import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

export function DeliveryRecordCard({
  onOpenSession,
  record,
}: {
  onOpenSession: () => void
  record: MobileScheduleDeliveryRecord
}): React.JSX.Element {
  const theme = useAppTheme()
  const s = useThemedStyles(makeScheduleDetailStyles)
  const [expanded, setExpanded] = useState(false)
  const formatStamp = (iso: string): string => {
    const ms = Date.parse(iso)
    return Number.isNaN(ms) ? iso : new Date(ms).toLocaleString()
  }
  const hasLongPrompt = record.prompt !== undefined && (record.prompt.length > 90 || record.prompt.includes('\n'))
  return (
    <View style={s.recordCard}>
      <View style={s.recordHead}>
        <Text style={s.recordTime}>
          {format('schedule.deliveryDeliveredAt', { time: formatStamp(record.deliveredAt) })}
        </Text>
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={onOpenSession}
          style={({ pressed }) => [s.openSessionBtn, pressed && s.pressed]}
        >
          <NativeIcon name="new-chat-outline" size={14} color={theme.colors.accent} />
          <Text style={s.openSessionText}>{message('schedule.deliveryOpenSession')}</Text>
        </Pressable>
      </View>
      <Text style={s.recordSubTime}>
        {format('schedule.deliveryScheduledAt', { time: formatStamp(record.scheduledAt) })}
      </Text>
      {record.prompt ? (
        <>
          <Text numberOfLines={expanded ? undefined : 2} selectable style={s.recordPrompt}>
            {record.prompt}
          </Text>
          {hasLongPrompt ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => setExpanded((current) => !current)}
              style={s.expandRow}
            >
              <Text style={s.expandText}>
                {message(expanded ? 'schedule.deliveryCollapse' : 'schedule.deliveryExpand')}
              </Text>
              <NativeIcon
                name={expanded ? 'chevron-up-outline' : 'chevron-down-outline'}
                size={13}
                color={theme.colors.accent}
              />
            </Pressable>
          ) : null}
        </>
      ) : null}
    </View>
  )
}

export const makeScheduleDetailStyles = (theme: AppTheme) =>
  StyleSheet.create({
    safe: { backgroundColor: theme.colors.canvas, flex: 1 },
    flex: { flex: 1 },
    header: {
      alignItems: 'center',
      borderBottomColor: theme.colors.borderHairline,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      gap: 8,
      minHeight: 48,
      paddingHorizontal: 12,
    },
    headerIcon: { alignItems: 'center', height: 36, justifyContent: 'center', width: 36 },
    headerTitle: { color: theme.colors.ink, flex: 1, fontSize: 16, fontWeight: '500', lineHeight: 24 },
    headerActions: { alignItems: 'center', flexDirection: 'row', gap: 4 },
    tabs: {
      borderBottomColor: theme.colors.borderHairline,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 8,
    },
    tab: { borderRadius: theme.radius.sm, paddingHorizontal: 12, paddingVertical: 6 },
    tabSelected: { backgroundColor: theme.colors.interactiveHover },
    tabText: { color: theme.colors.inkTertiary, fontSize: 14, lineHeight: 20 },
    tabTextSelected: { color: theme.colors.ink, fontWeight: '500' },
    body: { gap: 12, padding: 16, paddingBottom: 32 },
    banner: { borderRadius: theme.radius.control, borderWidth: StyleSheet.hairlineWidth, gap: 6, padding: 12 },
    bannerInfo: { backgroundColor: theme.colors.accentSoft, borderColor: theme.colors.accent },
    bannerError: { backgroundColor: theme.colors.dangerSoft, borderColor: theme.colors.dangerBorder },
    bannerInfoText: { color: theme.colors.accentText, fontSize: 13, lineHeight: 20 },
    bannerErrorText: { color: theme.colors.danger, fontSize: 13, lineHeight: 20 },
    reloadLink: { color: theme.colors.accent, fontSize: 13, fontWeight: '600', lineHeight: 20 },
    summaryCard: {
      backgroundColor: theme.colors.surfaceRaised,
      borderColor: theme.colors.border,
      borderRadius: theme.radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      gap: 6,
      padding: 14,
    },
    summaryRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    statusPill: {
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: theme.radius.pill,
      color: theme.colors.inkMuted,
      fontSize: 11,
      fontWeight: '500',
      lineHeight: 17,
      overflow: 'hidden',
      paddingHorizontal: 8,
      paddingVertical: 1,
    },
    summaryMeta: { color: theme.colors.ink, fontSize: 13, fontWeight: '500', lineHeight: 20 },
    summaryDetail: { color: theme.colors.inkTertiary, fontSize: 12, lineHeight: 18 },
    targetRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 },
    targetLabel: { color: theme.colors.inkMuted, fontSize: 13, lineHeight: 20 },
    openSessionBtn: { alignItems: 'center', flexDirection: 'row', gap: 4, minHeight: 32, paddingHorizontal: 4 },
    openSessionText: { color: theme.colors.accent, fontSize: 13, fontWeight: '500', lineHeight: 20 },
    fieldLabel: { color: theme.colors.ink, fontSize: 13, fontWeight: '500', lineHeight: 20 },
    input: {
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: theme.radius.control,
      color: theme.colors.ink,
      fontSize: 15,
      lineHeight: 22,
      minHeight: 44,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    multiline: { minHeight: 88, textAlignVertical: 'top' },
    mono: { fontFamily: MONOSPACE_FONT },
    select: {
      alignItems: 'center',
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: theme.radius.control,
      flexDirection: 'row',
      justifyContent: 'space-between',
      minHeight: 44,
      paddingHorizontal: 12,
    },
    selectText: { color: theme.colors.ink, fontSize: 15, lineHeight: 22 },
    weekdays: { flexDirection: 'row', gap: 6 },
    weekday: {
      alignItems: 'center',
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: theme.radius.control,
      height: 32,
      justifyContent: 'center',
      width: 32,
    },
    weekdayOn: { backgroundColor: theme.colors.accent },
    weekdayText: { color: theme.colors.inkMuted, fontSize: 13, lineHeight: 18 },
    weekdayTextOn: { color: theme.colors.onAccent, fontWeight: '600' },
    editActions: { flexDirection: 'row', gap: 8, justifyContent: 'flex-end', marginTop: 4 },
    center: { alignItems: 'center', gap: 10, paddingVertical: 32 },
    muted: { color: theme.colors.inkTertiary, fontSize: 13, lineHeight: 20 },
    retentionNote: { color: theme.colors.inkTertiary, fontSize: 12, lineHeight: 18 },
    recordCard: {
      backgroundColor: theme.colors.surfaceRaised,
      borderColor: theme.colors.border,
      borderRadius: theme.radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      gap: 6,
      padding: 14,
    },
    recordHead: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
    recordTime: { color: theme.colors.ink, flex: 1, fontSize: 13, fontWeight: '500', lineHeight: 20 },
    recordSubTime: { color: theme.colors.inkTertiary, fontSize: 12, lineHeight: 18 },
    recordPrompt: { color: theme.colors.inkMuted, fontSize: 13, lineHeight: 20 },
    expandRow: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 4, minHeight: 28 },
    expandText: { color: theme.colors.accent, fontSize: 12, fontWeight: '500', lineHeight: 18 },
    disabled: { opacity: 0.4 },
    pressed: { opacity: 0.62 },
  })
