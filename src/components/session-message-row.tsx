import { type MobileApi } from '@/api/mobile-api'
import {
  NativeCommandRow,
  NativeCompactionRow,
  NativeReasoningRow,
  NativeRetryRow,
  NativeTurnErrorRow,
  NativeTurnMaxTokensRow,
} from '@/components/native-conversation-status'
import { copyTextLabel, measureCopy } from '@/components/copy-feedback'
import { tapFeedback } from '@/components/haptics'
import { NativeAnchoredPanel } from '@/components/native-anchored-panel'
import { NativeMenuPanel, type NativeMenuOption } from '@/components/native-menu-panel'
import { NativeSelectTextSheet } from '@/components/native-select-text-sheet'
import { shareAssistantMessage } from '@/export/message-share'
import { NativeContextRow } from '@/components/native-context-row'
import { NativeIcon } from '@/components/native-icon'
import { NativeMarkdown } from '@/components/native-markdown'
import { NativeMessageAttachments } from '@/components/native-message-attachments'
import { NativeSwipeableRow } from '@/components/native-swipeable-row'
import { userReferenceTargets } from '@/components/user-references'
import { NativeMessageFeedback } from '@/components/native-message-feedback'
import { NativeToolCard } from '@/components/native-tool-card'
import {
  formatExactStatisticsTokens,
  formatStatisticsCacheHit,
  formatStatisticsTokens,
} from '@/components/session-stats-logic'
import { format } from '@/locale'
import { type NativeConversationRow, type TurnTokenUsage as TurnUsage } from '@/components/session-conversation-logic'
import {
  MESSAGE_ACTION_HIT_SLOP,
  formatMessageTime,
  messageActionLayout,
  type MessageActionAlignment,
} from '@/components/session-message-logic'
import { makeSessionStyles } from '@/components/session-screen-styles'
import { t as message } from '@/locale'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import { FIXED_GEOMETRY_FONT_CAP } from '@/theme/text-scale'
import * as Clipboard from 'expo-clipboard'
import { memo, useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, Platform, Pressable, Text, View, useWindowDimensions } from 'react-native'

const copyCodeBlock = async (code: string): Promise<void> => {
  await Clipboard.setStringAsync(code)
}

export const MessageRow = memo(function MessageRow({
  item,
  compact = false,
  onBranch,
  settledReasoningPreview = true,
  showActions = true,
  event,
  api,
  sessionId,
  onQuote,
  onOpenFile,
  onOpenSession,
}: {
  item: NativeConversationRow
  /** Forks the session at this row's message; the drawer owns the same action. */
  onBranch?: (sourceSeq: number) => void
  settledReasoningPreview?: boolean
  showActions?: boolean
  /** Mid-turn block: the copy control only, without the clock, rating and branch action. */
  compact?: boolean
  event: Record<string, unknown> | undefined
  api: MobileApi | undefined
  sessionId: string | undefined
  /** Copies this message into the composer as a Markdown quote. */
  onQuote?: (text: string) => void
  /** Opens a workspace file in the in-app deliverable preview sheet. */
  onOpenFile?: (path: string) => void
  /** Navigates to a referenced session chip. */
  onOpenSession?: (sessionId: string) => void
}): React.JSX.Element {
  const s = useThemedStyles(makeSessionStyles)
  const theme = useAppTheme()
  const attachments =
    api !== undefined && sessionId !== undefined ? (
      <NativeMessageAttachments api={api} sessionId={sessionId} event={event} />
    ) : null
  // The Web puts the rating pair inside the same action strip as Copy, between
  // Copy and the tail clock (MessageIconActions `.actions`).
  const feedback =
    api !== undefined && sessionId !== undefined ? (
      <NativeMessageFeedback api={api} event={event} inline sessionId={sessionId} />
    ) : null
  // The desktop draws one chip per reference above the bubble, resolved from the
  // input machine. The phone reads the same mentions back out of the durable text.
  const references = item.kind === 'user' ? userReferenceTargets(item.text) : []
  if (item.kind === 'user')
    return (
      <NativeSwipeableRow onSwipeLeft={onQuote ? () => onQuote(item.text) : undefined} style={s.userRow}>
        {references.length === 0 ? null : (
          <View style={s.referenceRow}>
            {references.map((reference) => {
              const handlePress =
                reference.kind === 'session'
                  ? onOpenSession
                    ? () => onOpenSession(reference.target)
                    : undefined
                  : onOpenFile
                    ? () => onOpenFile(reference.target)
                    : undefined
              return (
                <Pressable
                  accessibilityLabel={message('conversation.referenceChip')}
                  accessibilityRole={handlePress ? 'button' : undefined}
                  disabled={!handlePress}
                  key={`${reference.kind}:${reference.target}`}
                  onPress={handlePress}
                  style={({ pressed }) => [s.referenceChip, pressed && handlePress && s.pressed]}
                >
                  <NativeIcon
                    name={reference.kind === 'session' ? 'new-chat-outline' : 'workspace-tree-outline'}
                    size={11}
                    color={handlePress ? theme.colors.accent : theme.colors.inkMuted}
                  />
                  <Text numberOfLines={1} style={[s.referenceText, handlePress && { color: theme.colors.accent }]}>
                    {reference.label}
                  </Text>
                </Pressable>
              )
            })}
          </View>
        )}
        <View style={s.userBubble}>
          <Text selectable style={s.userText}>
            {item.text}
          </Text>
        </View>
        {attachments}
        <MessageActions
          alignment="user"
          text={item.text}
          time={item.time}
          {...(onQuote === undefined ? {} : { onQuote: () => onQuote(item.text) })}
        />
      </NativeSwipeableRow>
    )
  if (item.kind === 'reasoning')
    return <NativeReasoningRow row={item} settledReasoningPreview={settledReasoningPreview} />
  if (item.kind === 'retry') return <NativeRetryRow row={item} />
  if (item.kind === 'turn-error') return <NativeTurnErrorRow row={item} sessionId={sessionId} />
  if (item.kind === 'turn-max-tokens') return <NativeTurnMaxTokensRow />
  if (item.kind === 'command') return <NativeCommandRow row={item} />
  if (item.kind === 'compaction') return <NativeCompactionRow row={item} />
  // The deliverables row renders through its own component; this renderer keeps the
  // union exhaustive for every other kind.
  if (item.kind === 'context') return <NativeContextRow row={item} />
  if (item.kind === 'deliverables' || item.kind === 'turn-trigger') return <></>
  if (item.kind === 'tool')
    return (
      <View style={s.toolRow}>
        <NativeToolCard api={api} onOpenFile={onOpenFile} row={item} sessionId={sessionId} />
      </View>
    )
  return (
    <NativeSwipeableRow onSwipeLeft={onQuote ? () => onQuote(item.text) : undefined} style={s.assistantRow}>
      <NativeMarkdown
        markdown={item.text}
        onCopyCode={copyCodeBlock}
        onOpenWorkspacePath={onOpenFile}
        sessionId={sessionId}
      />
      {attachments}
      {showActions ? (
        <MessageActions
          alignment="assistant"
          compact={compact}
          text={item.text}
          time={compact ? undefined : item.time}
          trailing={
            compact ? undefined : (
              <>
                {feedback}
                {item.kind === 'assistant' && item.usage !== undefined ? <NativeTurnUsage usage={item.usage} /> : null}
              </>
            )
          }
          {...(compact || onBranch === undefined || item.sourceSeq === undefined
            ? {}
            : { onBranch: () => onBranch(item.sourceSeq as number) })}
          {...(onQuote === undefined ? {} : { onQuote: () => onQuote(item.text) })}
        />
      ) : null}
    </NativeSwipeableRow>
  )
})

/** The desktop's `TurnUsagePanel`: a database control that opens the Turn's accounting. */
function NativeTurnUsage({ usage }: { usage: TurnUsage }): React.JSX.Element {
  const theme = useAppTheme()
  const s = useThemedStyles(makeSessionStyles)
  const { width } = useWindowDimensions()
  const [open, setOpen] = useState(false)
  const anchor = useRef<View>(null)
  // `TurnUsagePanel.module.css` (`@media (max-width: 480px)`): collapse to the 28pt
  // icon button below 480pt so the inline token text never squeezes the trailing clock.
  const compact = width < 480
  return (
    <>
      <View collapsable={false} ref={anchor}>
        <Pressable
          android_ripple={{ borderless: false }}
          accessibilityRole="button"
          accessibilityLabel={format('conversation.usageLabel', { total: formatStatisticsTokens(usage.totalTokens) })}
          hitSlop={MESSAGE_ACTION_HIT_SLOP}
          onPress={() => setOpen(true)}
          style={({ pressed }) => [messageActionLayout('assistant'), s.actionButton, pressed && s.pressed]}
        >
          <NativeIcon name="database-outline" size={15} color={theme.colors.inkTertiary} />
        </Pressable>
      </View>
      {compact ? null : (
        <Text numberOfLines={1} style={s.actionUsage}>
          {format('conversation.usageLabel', { total: formatStatisticsTokens(usage.totalTokens) })}
        </Text>
      )}
      <NativeAnchoredPanel anchorRef={anchor} onClose={() => setOpen(false)} open={open}>
        <View style={s.usagePanel}>
          <View style={s.usageHeader}>
            <View style={s.usageHeaderLabel}>
              <NativeIcon name="database-outline" size={14} color={theme.colors.ink} />
              <Text style={s.usageTitle}>{message('conversation.usageTitle')}</Text>
            </View>
            <Text style={s.usageHeadline}>
              {format('session.statsTokens', { count: formatExactStatisticsTokens(usage.totalTokens) })}
            </Text>
          </View>
          <View style={s.usageRule} />
          <View style={s.usageDetails}>
            {buildTurnUsageRows(usage).map((row) => (
              <View key={row.label} style={s.usageRow}>
                <Text style={s.usageLabel}>{row.label}</Text>
                <Text style={s.usageValue}>{row.value}</Text>
              </View>
            ))}
          </View>
        </View>
      </NativeAnchoredPanel>
    </>
  )
}

function buildTurnUsageRows(usage: TurnUsage): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = []
  const exactTokens = (count: number) => format('session.statsTokens', { count: formatExactStatisticsTokens(count) })
  if (usage.routes !== undefined && usage.routes.length > 0) {
    rows.push({
      label: message('conversation.usageModel'),
      value: usage.routes.map((route) => `${route.provider}/${route.model}`).join(', '),
    })
  }
  if (usage.cacheReadTokens !== undefined) {
    const cacheHit = formatStatisticsCacheHit(
      usage.cacheReadTokens,
      Math.max(0, usage.totalTokens - usage.outputTokens),
      1,
    )
    if (cacheHit !== undefined) {
      rows.push({ label: message('conversation.usageCacheHit'), value: `${cacheHit}%` })
    }
  }
  const hasCacheBuckets = usage.cacheReadTokens !== undefined || usage.cacheWriteTokens !== undefined
  rows.push({
    label: hasCacheBuckets ? message('conversation.usageUncachedInput') : message('conversation.usageInput'),
    value: exactTokens(usage.inputTokens),
  })
  if (usage.cacheReadTokens !== undefined) {
    rows.push({ label: message('conversation.usageCacheRead'), value: exactTokens(usage.cacheReadTokens) })
  }
  if (usage.cacheWriteTokens !== undefined) {
    rows.push({ label: message('conversation.usageCacheWrite'), value: exactTokens(usage.cacheWriteTokens) })
  }
  const reasoningTail =
    usage.reasoningTokens !== undefined
      ? format('conversation.usageReasoning', { tokens: exactTokens(usage.reasoningTokens) })
      : ''
  rows.push({
    label: message('conversation.usageOutput'),
    value: `${exactTokens(usage.outputTokens)}${reasoningTail}`,
  })
  rows.push({ label: message('conversation.usageCalls'), value: String(usage.calls) })
  return rows
}

export function MessageActions({
  alignment,
  compact = false,
  onBranch,
  onQuote,
  text,
  time,
  trailing,
}: {
  alignment: MessageActionAlignment
  /** Renders the copy control alone; a mid-turn block does not repeat the clock or branch. */
  compact?: boolean
  text: string
  /** Opens a reply that quotes this message; the desktop reaches the same place by selecting text. */
  onQuote?: () => void
  time?: number
  /** Rating controls the Web draws between Copy and the branch action. */
  trailing?: React.ReactNode
  /** Forks the session at this message; omission hides the branch control. */
  onBranch?: () => void
}): React.JSX.Element {
  const theme = useAppTheme()
  const s = useThemedStyles(makeSessionStyles)
  const [copied, setCopied] = useState(false)
  const [selectOpen, setSelectOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)
  // The phone cannot show the selection a copy takes, so the confirmation names it.
  const [copySize, setCopySize] = useState<string | undefined>(undefined)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const selectTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current)
      if (selectTimer.current !== null) clearTimeout(selectTimer.current)
    },
    [],
  )

  const copy = async (): Promise<void> => {
    if (copied) return
    const size = measureCopy(text)
    const label = copyTextLabel(size)
    try {
      await Clipboard.setStringAsync(text)
      tapFeedback()
      setCopied(true)
      setCopyFailed(false)
      setCopySize(label)
      void AccessibilityInfo.announceForAccessibility(label)
      if (timer.current !== null) clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        timer.current = null
        setCopied(false)
        setCopySize(undefined)
      }, 1200)
    } catch {
      setCopyFailed(true)
      void AccessibilityInfo.announceForAccessibility(message('conversation.copyFailed'))
    }
  }

  return (
    <View style={[s.actionRow, alignment === 'user' ? s.actionRowUser : s.actionRowAssistant]}>
      {/* `.timeStart` leads a user row; `.timeEnd` follows an assistant row's icons. */}
      {compact || time === undefined || alignment !== 'user' ? null : (
        <Text
          ellipsizeMode="tail"
          maxFontSizeMultiplier={FIXED_GEOMETRY_FONT_CAP}
          numberOfLines={1}
          style={[s.actionTime, s.actionTimeUser]}
        >
          {formatMessageTime(time)}
        </Text>
      )}
      <Pressable
        android_ripple={{ borderless: false }}
        accessibilityRole="button"
        accessibilityLabel={
          copied
            ? (copySize ?? message('conversation.copied'))
            : copyFailed
              ? message('conversation.copyFailedTitle')
              : message('conversation.copyMessage')
        }
        accessibilityState={{ selected: copied }}
        onPress={() => void copy()}
        hitSlop={MESSAGE_ACTION_HIT_SLOP}
        style={({ pressed }) => [messageActionLayout(alignment), s.actionButton, pressed && s.pressed]}
      >
        <NativeIcon
          name={copied ? 'check-outline' : 'copy-outline'}
          size={15}
          color={copied ? theme.colors.success : copyFailed ? theme.colors.danger : theme.colors.inkTertiary}
        />
      </Pressable>
      {/* The size sits beside the icon, not inside it: a width change on the button
          itself would shift every sibling in the action row. */}
      {copySize === undefined ? null : (
        <Text ellipsizeMode="tail" numberOfLines={1} style={s.actionCopySize}>
          {copySize}
        </Text>
      )}
      {trailing}
      {(() => {
        const overflowOptions: NativeMenuOption[] = []
        if (!compact && text) {
          overflowOptions.push({
            icon: 'flat-list-outline',
            label: message('conversation.selectText'),
            value: 'select',
          })
        }
        if (!compact && text && alignment === 'assistant') {
          overflowOptions.push({
            icon: 'share-outline',
            label: message('conversation.shareMessage'),
            value: 'share',
          })
        }
        if (onQuote !== undefined) {
          overflowOptions.push({
            icon: 'chevrons-up-down-outline',
            label: message('conversation.quoteMessage'),
            value: 'quote',
          })
        }
        if (onBranch !== undefined) {
          overflowOptions.push({
            icon: 'branch-outline',
            label: message('conversation.branchFromMessage'),
            value: 'branch',
          })
        }
        if (overflowOptions.length === 0) return null
        return (
          <>
            <Pressable
              android_ripple={{ borderless: false }}
              accessibilityRole="button"
              accessibilityLabel={message('conversation.moreActions')}
              onPress={() => {
                if (selectTimer.current !== null) {
                  clearTimeout(selectTimer.current)
                  selectTimer.current = null
                }
                tapFeedback()
                setMoreOpen(true)
              }}
              hitSlop={MESSAGE_ACTION_HIT_SLOP}
              style={({ pressed }) => [messageActionLayout(alignment), s.actionButton, pressed && s.pressed]}
            >
              <NativeIcon name="ellipsis-outline" size={16} color={theme.colors.inkTertiary} />
            </Pressable>
            <NativeMenuPanel
              actionMenu
              groups={[{ options: overflowOptions }]}
              onClose={() => setMoreOpen(false)}
              onSelect={(value) => {
                setMoreOpen(false)
                if (value === 'select') {
                  if (Platform.OS === 'ios') {
                    if (selectTimer.current !== null) clearTimeout(selectTimer.current)
                    selectTimer.current = setTimeout(() => {
                      selectTimer.current = null
                      setSelectOpen(true)
                    }, 300)
                  } else {
                    setSelectOpen(true)
                  }
                } else if (value === 'share') {
                  tapFeedback()
                  void shareAssistantMessage(text)
                } else if (value === 'quote') onQuote?.()
                else if (value === 'branch') onBranch?.()
              }}
              open={moreOpen}
            />
          </>
        )
      })()}
      {selectOpen ? <NativeSelectTextSheet open={selectOpen} onClose={() => setSelectOpen(false)} text={text} /> : null}
      {compact || time === undefined || alignment !== 'assistant' ? null : (
        <Text ellipsizeMode="tail" numberOfLines={1} style={[s.actionTime, s.actionTimeEnd]}>
          {formatMessageTime(time)}
        </Text>
      )}
    </View>
  )
}
