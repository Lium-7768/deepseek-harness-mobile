import { questionOptionAccessibility } from '@/components/interaction-state'
import { NativeActionButton } from '@/components/native-action-button'
import { NativeIcon } from '@/components/native-icon'
import { usesStackedFields } from '@/components/native-layout'
import { format, t as message } from '@/locale'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import type {
  DshQuestion,
  PendingApprovalInteraction,
  PendingInteraction,
  PendingQuestionInteraction,
} from '@/types/mobile'
import { memo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native'

type AnswerDraft = Record<string, { selected: string[]; custom: string }>

export const NativeInlineInteractionDock = memo(function NativeInlineInteractionDock({
  interactions,
  onOpenFullScreen,
  onRespond,
  submitting,
}: {
  interactions: readonly PendingInteraction[]
  onOpenFullScreen: () => void
  onRespond: (rpcId: string, result: unknown) => void
  submitting: boolean
}): React.JSX.Element | null {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const [collapsed, setCollapsed] = useState(false)
  const head = interactions[0]
  if (!head) return null

  const isApproval = head.type === 'approval/requested'
  const kicker = isApproval ? message('interactions.permissionRequest') : message('interactions.question')
  const summaryTitle = isApproval
    ? head.payload.toolName
    : (head.payload.questions[0]?.question ?? message('interactions.question'))

  return (
    <View style={s.dock}>
      <View style={s.header}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setCollapsed((c) => !c)}
          style={({ pressed }) => [s.headerTitleRow, pressed && s.pressed]}
        >
          <NativeIcon
            name={isApproval ? 'shield-outline' : 'new-chat-outline'}
            size={15}
            color={theme.colors.warningText}
          />
          <Text numberOfLines={1} style={s.kicker}>
            {kicker}
            {interactions.length > 1 ? ` · 1/${interactions.length}` : ''}
          </Text>
          {collapsed ? (
            <Text numberOfLines={1} style={s.collapsedSummary}>
              {summaryTitle}
            </Text>
          ) : null}
        </Pressable>
        <View style={s.headerActions}>
          <Pressable
            accessibilityRole="button"
            hitSlop={6}
            onPress={onOpenFullScreen}
            style={({ pressed }) => [s.linkBtn, pressed && s.pressed]}
          >
            <Text style={s.linkText}>{format('interactions.inlineExpandAll', { count: interactions.length })}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            hitSlop={6}
            onPress={() => setCollapsed((c) => !c)}
            style={({ pressed }) => [s.iconBtn, pressed && s.pressed]}
          >
            <NativeIcon
              name={collapsed ? 'chevron-up-outline' : 'chevron-down-outline'}
              size={16}
              color={theme.colors.inkTertiary}
            />
          </Pressable>
        </View>
      </View>
      {collapsed ? null : isApproval ? (
        <InlineApprovalBody interaction={head} onRespond={onRespond} submitting={submitting} />
      ) : (
        <InlineQuestionBody
          interaction={head}
          onOpenFullScreen={onOpenFullScreen}
          onRespond={onRespond}
          submitting={submitting}
        />
      )}
    </View>
  )
})

function InlineApprovalBody({
  interaction,
  onRespond,
  submitting,
}: {
  interaction: PendingApprovalInteraction
  onRespond: (rpcId: string, result: unknown) => void
  submitting: boolean
}): React.JSX.Element {
  const s = useThemedStyles(makeStyles)
  const { width, fontScale } = useWindowDimensions()
  const stack = usesStackedFields(width, fontScale)
  const { payload } = interaction
  const reason = payload.reason ?? message('interactions.permissionIntro')
  const answer = (outcome: 'allowed-once' | 'rejected') => {
    onRespond(interaction.rpcId, {
      ok: true,
      value: {
        sessionId: interaction.sessionId,
        approvalId: payload.approvalId,
        outcome,
      },
    })
  }
  return (
    <View style={s.body}>
      <Text numberOfLines={2} style={s.title}>
        {payload.toolName}
      </Text>
      <Text numberOfLines={3} style={s.detail}>
        {reason}
      </Text>
      <View style={[s.btnRow, stack && s.btnRowStack]}>
        <NativeActionButton
          disabled={submitting}
          icon="close-outline"
          label={message('interactions.deny')}
          onPress={() => answer('rejected')}
          style={[s.btn, stack && s.btnStack]}
          variant="danger"
        />
        <NativeActionButton
          disabled={submitting}
          icon="check-outline"
          label={message('interactions.allowOnce')}
          onPress={() => answer('allowed-once')}
          style={[s.btn, stack && s.btnStack]}
        />
      </View>
    </View>
  )
}

function InlineQuestionBody({
  interaction,
  onOpenFullScreen,
  onRespond,
  submitting,
}: {
  interaction: PendingQuestionInteraction
  onOpenFullScreen: () => void
  onRespond: (rpcId: string, result: unknown) => void
  submitting: boolean
}): React.JSX.Element {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const [draft, setDraft] = useState<AnswerDraft>({})
  const [customOpen, setCustomOpen] = useState<Record<string, boolean>>({})
  const questions = interaction.payload.questions
  const isPlanReview = questions.length === 1 && questions[0]?.intent?.kind === 'plan-review'

  if (isPlanReview && questions[0]) {
    const q = questions[0]
    const approveLabel = q.intent?.approve
    const declineLabel = (q.options ?? []).find((o) => o.label !== approveLabel)?.label
    const answerPlan = (selected: string) =>
      onRespond(interaction.rpcId, {
        ok: true,
        value: { sessionId: interaction.sessionId, answer: { answers: [{ id: q.id, selected: [selected] }] } },
      })
    return (
      <View style={s.body}>
        <Text numberOfLines={2} style={s.title}>
          {q.question}
        </Text>
        {q.detail ? (
          <Pressable onPress={onOpenFullScreen} style={s.planPreview}>
            <Text numberOfLines={4} style={s.detail}>
              {q.detail}
            </Text>
          </Pressable>
        ) : null}
        <View style={s.btnRow}>
          {declineLabel ? (
            <NativeActionButton
              disabled={submitting}
              icon="close-outline"
              label={declineLabel}
              onPress={() => answerPlan(declineLabel)}
              style={s.btn}
              variant="danger"
            />
          ) : null}
          {approveLabel ? (
            <NativeActionButton
              disabled={submitting}
              icon="check-outline"
              label={approveLabel}
              onPress={() => answerPlan(approveLabel)}
              style={s.btn}
            />
          ) : null}
        </View>
      </View>
    )
  }

  const complete = questions.every((q) => {
    const ans = draft[q.id]
    return ans !== undefined && (ans.selected.length > 0 || ans.custom.trim() !== '')
  })

  const toggleOption = (question: DshQuestion, label: string) => {
    const current = draft[question.id]?.selected ?? []
    const next = question.multiSelect
      ? current.includes(label)
        ? current.filter((x) => x !== label)
        : [...current, label]
      : [label]
    setDraft((prev) => ({
      ...prev,
      [question.id]: { selected: next, custom: prev[question.id]?.custom ?? '' },
    }))
  }

  const submit = () =>
    onRespond(interaction.rpcId, {
      ok: true,
      value: {
        sessionId: interaction.sessionId,
        answer: {
          answers: questions.map((q) => {
            const ans = draft[q.id] ?? { selected: [], custom: '' }
            return {
              id: q.id,
              selected: ans.selected,
              ...(ans.custom.trim() === '' ? {} : { custom: ans.custom.trim() }),
            }
          }),
        },
      },
    })

  return (
    <ScrollView keyboardShouldPersistTaps="handled" style={s.questionScroll}>
      <View style={s.body}>
        {questions.map((q) => (
          <View key={q.id} style={s.questionBlock}>
            <Text style={s.title}>{q.question}</Text>
            {q.detail ? (
              <Text numberOfLines={2} style={s.detail}>
                {q.detail}
              </Text>
            ) : null}
            <View style={s.optionsWrap}>
              {(q.options ?? []).map((opt) => {
                const active = (draft[q.id]?.selected ?? []).includes(opt.label)
                const a11y = questionOptionAccessibility({
                  multiSelect: q.multiSelect === true,
                  selected: active,
                  submitting,
                })
                return (
                  <Pressable
                    key={opt.label}
                    accessibilityRole={a11y.role}
                    accessibilityState={a11y.state}
                    disabled={a11y.disabled}
                    onPress={() => toggleOption(q, opt.label)}
                    style={[s.optionChip, active && s.optionChipActive]}
                  >
                    <Text style={[s.optionText, active && s.optionTextActive]}>{opt.label}</Text>
                  </Pressable>
                )
              })}
            </View>
            {customOpen[q.id] || (draft[q.id]?.custom ?? '') !== '' ? (
              <TextInput
                editable={!submitting}
                onChangeText={(custom) =>
                  setDraft((prev) => ({
                    ...prev,
                    [q.id]: { selected: prev[q.id]?.selected ?? [], custom },
                  }))
                }
                placeholder={message('interactions.customAnswerPlaceholder')}
                placeholderTextColor={theme.colors.inkFaint}
                style={s.customInput}
                value={draft[q.id]?.custom ?? ''}
              />
            ) : (
              <Pressable
                accessibilityRole="button"
                onPress={() => setCustomOpen((prev) => ({ ...prev, [q.id]: true }))}
                style={({ pressed }) => [s.customLink, pressed && s.pressed]}
              >
                <NativeIcon name="edit-outline" size={13} color={theme.colors.accent} />
                <Text style={s.linkText}>{message('interactions.customAnswerToggle')}</Text>
              </Pressable>
            )}
          </View>
        ))}
        <NativeActionButton
          disabled={!complete || submitting}
          icon="paper-plane-outline"
          label={submitting ? message('interactions.responding') : message('interactions.respond')}
          loading={submitting}
          onPress={submit}
        />
      </View>
    </ScrollView>
  )
}

const makeStyles = (theme: AppTheme) =>
  StyleSheet.create({
    dock: {
      backgroundColor: theme.colors.surfaceRaised,
      borderColor: theme.colors.warning,
      borderRadius: theme.radius.lg,
      borderWidth: 1,
      marginBottom: 8,
      overflow: 'hidden',
    },
    header: {
      alignItems: 'center',
      backgroundColor: theme.colors.warningSoft,
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    headerTitleRow: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 6, minWidth: 0 },
    headerActions: { alignItems: 'center', flexDirection: 'row', gap: 8 },
    kicker: { color: theme.colors.warningText, fontSize: 12, fontWeight: '600', lineHeight: 16 },
    collapsedSummary: { color: theme.colors.inkMuted, flex: 1, fontSize: 12, lineHeight: 16 },
    linkBtn: { paddingHorizontal: 4, paddingVertical: 2 },
    linkText: { color: theme.colors.accent, fontSize: 12, fontWeight: '500', lineHeight: 16 },
    iconBtn: { alignItems: 'center', height: 24, justifyContent: 'center', width: 24 },
    body: { gap: 8, padding: 12 },
    title: { color: theme.colors.ink, fontSize: 14, fontWeight: '600', lineHeight: 20 },
    detail: { color: theme.colors.inkMuted, fontSize: 13, lineHeight: 18 },
    planPreview: {
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: theme.radius.md,
      padding: 8,
    },
    btnRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
    btnRowStack: { flexDirection: 'column' },
    btn: { flex: 1 },
    btnStack: { flex: 0, width: '100%' },
    questionScroll: { maxHeight: 230 },
    questionBlock: { gap: 6 },
    optionsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    optionChip: {
      borderColor: theme.colors.borderStrong,
      borderRadius: theme.radius.md,
      borderWidth: 1,
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
    optionChipActive: { backgroundColor: theme.colors.accentSoft, borderColor: theme.colors.accent },
    optionText: { color: theme.colors.ink, fontSize: 13, fontWeight: '500', lineHeight: 18 },
    optionTextActive: { color: theme.colors.accent },
    customLink: { alignItems: 'center', flexDirection: 'row', gap: 4, paddingVertical: 2 },
    customInput: {
      backgroundColor: theme.colors.surface,
      borderColor: theme.colors.border,
      borderRadius: theme.radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      color: theme.colors.ink,
      fontSize: 13,
      minHeight: 38,
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
    pressed: { opacity: 0.65 },
  })
