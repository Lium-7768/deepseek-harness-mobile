import { tapFeedback } from '@/components/haptics'
import { approvalIntentOf, questionOptionAccessibility, type ApprovalIntentView } from '@/components/interaction-state'
import { NativeActionButton } from '@/components/native-action-button'
import { NativeIcon } from '@/components/native-icon'
import { usesStackedFields } from '@/components/native-layout'
import { format, t as message } from '@/locale'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import { MONOSPACE_FONT } from '@/theme/platform'
import type {
  DshQuestion,
  PendingApprovalInteraction,
  PendingInteraction,
  PendingQuestionInteraction,
} from '@/types/mobile'
import { memo, useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native'

type AnswerDraft = Record<string, { selected: string[]; custom: string }>

const HIGH_RISK_PATTERN =
  /\b(rm\s+-[rf]+|sudo\b|git\s+(?:push\s+--force|reset\s+--hard|clean\s+-fd)|chmod\s+777|mkfs|dd\s+if=|drop\s+table)/i

export function isHighRiskApprovalReason(toolName: string, reason?: string): boolean {
  return HIGH_RISK_PATTERN.test(toolName) || (reason !== undefined && HIGH_RISK_PATTERN.test(reason))
}

export const NativeInlineInteractionDock = memo(function NativeInlineInteractionDock({
  interactions,
  keyboardOpen = false,
  onHold,
  onOpenFullScreen,
  onRespond,
  submitting,
}: {
  interactions: readonly PendingInteraction[]
  keyboardOpen?: boolean
  onHold?: (rpcId: string) => Promise<boolean>
  onOpenFullScreen: () => void
  onRespond: (rpcId: string, result: unknown) => void
  submitting: boolean
}): React.JSX.Element | null {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const { height } = useWindowDimensions()
  const [collapsed, setCollapsed] = useState(false)
  useEffect(() => {
    if (keyboardOpen) setCollapsed(true)
  }, [keyboardOpen])
  const head = interactions[0]
  if (!head) return null

  const isApproval = head.type === 'approval/requested'
  const approvalIntent = isApproval ? undefined : approvalIntentOf(head.payload.questions)
  const kicker = isApproval
    ? message('interactions.permissionRequest')
    : approvalIntent !== undefined
      ? approvalIntent.subject?.name
        ? `${message('interactions.approvalTitle')} · ${approvalIntent.subject.name}`
        : message('interactions.approvalTitle')
      : message('interactions.question')
  const summaryTitle = isApproval
    ? head.payload.toolName
    : approvalIntent !== undefined
      ? approvalIntent.title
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
            name={isApproval || approvalIntent !== undefined ? 'shield-outline' : 'new-chat-outline'}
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
      {collapsed ? null : (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          nestedScrollEnabled
          style={maxBodyHeightStyle(Math.max(140, Math.min(260, Math.round(height * (keyboardOpen ? 0.2 : 0.3)))))}
        >
          {isApproval ? (
            <InlineApprovalBody
              interaction={head}
              onOpenFullScreen={onOpenFullScreen}
              onRespond={onRespond}
              submitting={submitting}
            />
          ) : (
            <InlineQuestionBody
              interaction={head}
              onHold={onHold}
              onOpenFullScreen={onOpenFullScreen}
              onRespond={onRespond}
              submitting={submitting}
            />
          )}
        </ScrollView>
      )}
    </View>
  )
})

function InlineApprovalBody({
  interaction,
  onOpenFullScreen,
  onRespond,
  submitting,
}: {
  interaction: PendingApprovalInteraction
  onOpenFullScreen: () => void
  onRespond: (rpcId: string, result: unknown) => void
  submitting: boolean
}): React.JSX.Element {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const { width, fontScale } = useWindowDimensions()
  const stack = usesStackedFields(width, fontScale)
  const { payload } = interaction
  const reason = payload.reason ?? message('interactions.permissionIntro')
  const highRisk = isHighRiskApprovalReason(payload.toolName, payload.reason)
  const answer = (outcome: 'allowed-once' | 'rejected') => {
    tapFeedback()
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
      <View style={s.toolMetaRow}>
        <View style={s.toolChip}>
          <NativeIcon color={theme.colors.inkMuted} name="code-outline" size={13} />
          <Text numberOfLines={1} style={s.toolChipText}>
            {payload.toolName}
          </Text>
        </View>
        {highRisk ? (
          <View style={s.riskBadge}>
            <NativeIcon color={theme.colors.danger} name="warning-triangle-outline" size={12} />
            <Text style={s.riskBadgeText}>{message('interactions.inlineHighRisk')}</Text>
          </View>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={onOpenFullScreen}
        style={({ pressed }) => [s.commandBox, highRisk && s.commandBoxRisk, pressed && s.pressed]}
      >
        <Text numberOfLines={4} style={payload.reason ? s.commandText : s.detail}>
          {reason}
        </Text>
      </Pressable>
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

function InlineApprovalIntentBody({
  approval,
  interaction,
  onHold,
  onOpenFullScreen,
  onRespond,
  submitting,
}: {
  approval: ApprovalIntentView
  interaction: PendingQuestionInteraction
  onHold?: (rpcId: string) => Promise<boolean>
  onOpenFullScreen: () => void
  onRespond: (rpcId: string, result: unknown) => void
  submitting: boolean
}): React.JSX.Element {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const { width, fontScale } = useWindowDimensions()
  const stack = usesStackedFields(width, fontScale)
  const [remember, setRemember] = useState(false)
  const [held, setHeld] = useState(false)

  useEffect(() => {
    if (interaction.payload.timeoutId === undefined || onHold === undefined || held) return
    let active = true
    void onHold(interaction.rpcId).then((ok) => {
      if (active && ok) setHeld(true)
    })
    return () => {
      active = false
    }
  }, [held, interaction.payload.timeoutId, interaction.rpcId, onHold])

  const sendVerdict = (allow: boolean) => {
    tapFeedback()
    const selected = allow
      ? remember && approval.remember !== undefined
        ? approval.remember.approve
        : approval.approveValue
      : remember && approval.remember !== undefined
        ? approval.remember.reject
        : approval.rejectValue
    onRespond(interaction.rpcId, {
      ok: true,
      value: { sessionId: interaction.sessionId, answer: { answers: [{ id: approval.id, selected: [selected] }] } },
    })
  }

  return (
    <View style={s.body}>
      <Text numberOfLines={2} style={s.title}>
        {approval.title}
      </Text>
      {approval.detail !== undefined ? (
        <Pressable accessibilityRole="button" onPress={onOpenFullScreen}>
          <Text numberOfLines={3} style={s.detail}>
            {approval.detail}
          </Text>
        </Pressable>
      ) : null}
      {approval.isCuaAppAccess || interaction.payload.timeoutId !== undefined ? (
        <View style={s.toolMetaRow}>
          {approval.isCuaAppAccess ? (
            <Pressable
              accessibilityRole="button"
              onPress={onOpenFullScreen}
              style={({ pressed }) => [s.inlineMetaBtn, pressed && s.pressed]}
            >
              <NativeIcon color={theme.colors.warningText} name="warning-outline" size={13} />
              <Text style={s.inlineWarnText}>{message('interactions.approvalRisks')}</Text>
            </Pressable>
          ) : null}
          {interaction.payload.timeoutId !== undefined ? (
            <Pressable
              accessibilityRole="button"
              disabled={held || onHold === undefined}
              onPress={() => {
                if (onHold !== undefined) {
                  void onHold(interaction.rpcId).then((ok) => {
                    if (ok) setHeld(true)
                  })
                }
              }}
              style={({ pressed }) => [s.inlineMetaBtn, pressed && s.pressed]}
            >
              <NativeIcon
                color={held ? theme.colors.accent : theme.colors.inkTertiary}
                name="clock-outline"
                size={13}
              />
              <Text style={[s.inlineMetaText, held && s.optionTextActive]}>
                {held ? message('interactions.approvalHeld') : message('interactions.approvalHold')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {approval.remember !== undefined ? (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: remember, disabled: submitting }}
          disabled={submitting}
          onPress={() => setRemember((prev) => !prev)}
          style={({ pressed }) => [s.customLink, pressed && s.pressed]}
        >
          <NativeIcon
            color={remember ? theme.colors.accent : theme.colors.inkTertiary}
            name={remember ? 'check-outline' : 'plus-outline'}
            size={14}
          />
          <Text style={s.rememberLabel}>{message('interactions.approvalRemember')}</Text>
        </Pressable>
      ) : null}
      <View style={[s.btnRow, stack && s.btnRowStack]}>
        <NativeActionButton
          disabled={submitting}
          icon="close-outline"
          label={approval.rejectLabel}
          onPress={() => sendVerdict(false)}
          style={[s.btn, stack && s.btnStack]}
          variant="danger"
        />
        <NativeActionButton
          disabled={submitting}
          icon="check-outline"
          label={approval.approveLabel}
          onPress={() => sendVerdict(true)}
          style={[s.btn, stack && s.btnStack]}
        />
      </View>
    </View>
  )
}

function InlineQuestionBody({
  interaction,
  onHold,
  onOpenFullScreen,
  onRespond,
  submitting,
}: {
  interaction: PendingQuestionInteraction
  onHold?: (rpcId: string) => Promise<boolean>
  onOpenFullScreen: () => void
  onRespond: (rpcId: string, result: unknown) => void
  submitting: boolean
}): React.JSX.Element {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const [draft, setDraft] = useState<AnswerDraft>({})
  const [customOpen, setCustomOpen] = useState<Record<string, boolean>>({})
  const questions = interaction.payload.questions
  const approval = approvalIntentOf(questions)
  if (approval !== undefined) {
    return (
      <InlineApprovalIntentBody
        approval={approval}
        interaction={interaction}
        onHold={onHold}
        onOpenFullScreen={onOpenFullScreen}
        onRespond={onRespond}
        submitting={submitting}
      />
    )
  }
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
      minHeight: 44,
      paddingLeft: 12,
      paddingRight: 8,
      paddingVertical: 4,
    },
    headerTitleRow: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 6, minHeight: 36, minWidth: 0 },
    headerActions: { alignItems: 'center', flexDirection: 'row', gap: 4 },
    kicker: { color: theme.colors.warningText, fontSize: 12, fontWeight: '600', lineHeight: 16 },
    collapsedSummary: { color: theme.colors.inkMuted, flex: 1, fontSize: 12, lineHeight: 16 },
    linkBtn: { justifyContent: 'center', minHeight: 36, paddingHorizontal: 8, paddingVertical: 6 },
    linkText: { color: theme.colors.accent, fontSize: 12, fontWeight: '500', lineHeight: 16 },
    iconBtn: { alignItems: 'center', height: 36, justifyContent: 'center', width: 36 },
    body: { gap: 8, padding: 12 },
    title: { color: theme.colors.ink, fontSize: 14, fontWeight: '600', lineHeight: 20 },
    detail: { color: theme.colors.inkMuted, fontSize: 13, lineHeight: 18 },
    toolMetaRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    toolChip: {
      alignItems: 'center',
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: theme.radius.sm,
      flexDirection: 'row',
      gap: 5,
      paddingHorizontal: 8,
      paddingVertical: 4,
    },
    toolChipText: {
      color: theme.colors.ink,
      fontFamily: MONOSPACE_FONT,
      fontSize: 12,
      fontWeight: '600',
      lineHeight: 16,
    },
    riskBadge: {
      alignItems: 'center',
      backgroundColor: theme.colors.dangerSoft,
      borderRadius: theme.radius.pill,
      flexDirection: 'row',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 3,
    },
    riskBadgeText: { color: theme.colors.danger, fontSize: 11, fontWeight: '600', lineHeight: 15 },
    commandBox: {
      backgroundColor: theme.colors.codeBackground,
      borderColor: theme.colors.borderHairline,
      borderRadius: theme.radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      paddingHorizontal: 10,
      paddingVertical: 8,
    },
    commandBoxRisk: {
      borderColor: theme.colors.danger,
    },
    commandText: {
      color: theme.colors.codeForeground,
      fontFamily: MONOSPACE_FONT,
      fontSize: 12,
      lineHeight: 18,
    },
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
    customLink: { alignItems: 'center', flexDirection: 'row', gap: 4, minHeight: 34, paddingVertical: 6 },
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
    inlineMetaBtn: { alignItems: 'center', flexDirection: 'row', gap: 4, minHeight: 34, paddingVertical: 6 },
    inlineMetaText: { color: theme.colors.inkTertiary, fontSize: 12, fontWeight: '500' },
    inlineWarnText: { color: theme.colors.warningText, fontSize: 12, fontWeight: '500' },
    rememberLabel: { color: theme.colors.ink, fontSize: 13 },
    pressed: { opacity: 0.65 },
  })

const MAX_HEIGHT_STYLE_CACHE = new Map<number, { maxHeight: number }>()

function maxBodyHeightStyle(maxHeight: number): { maxHeight: number } {
  let cached = MAX_HEIGHT_STYLE_CACHE.get(maxHeight)
  if (!cached) {
    cached = { maxHeight }
    MAX_HEIGHT_STYLE_CACHE.set(maxHeight, cached)
  }
  return cached
}
