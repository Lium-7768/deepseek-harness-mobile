import { tapFeedback } from '@/components/haptics'
import { NativeIcon } from '@/components/native-icon'
import { NativeRunningRing } from '@/components/native-running-ring'
import {
  formatIncompleteTodosCitation,
  todoCompletionRatio,
  todoProgressLabel,
  todoStatusLabel,
  type TodoItem,
} from '@/components/todo-logic'
import { t as message } from '@/locale'
import { useComposerDraftStore } from '@/state/composer-drafts'
import { showSnackbar } from '@/state/snackbar'
import type { AppTheme } from '@/theme'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import { useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'

/**
 * Renders the task list the desktop registers as `conversation.input.dock` id
 * `todo` (order 0, ahead of the goal bar and the queue).
 *
 * The dock collapses to one header row by default, exactly as `TodoPanel` does:
 * a checklist glyph, `任务`, the joined readings, and the disclosure chevron.
 * Expanding prints one line per task (tap to expand full multi-line text, long-press to copy),
 * plus an optional action to cite incomplete items into the composer draft.
 *
 * @param props - The validated tasks from the session's `todos` projection and optional draft session.
 * @returns The dock, or `null` when the projection holds no task.
 */
export function NativeTodoDock({
  keyboardOpen = false,
  sessionId,
  todos,
}: {
  keyboardOpen?: boolean
  sessionId?: string | undefined
  todos: TodoItem[] | undefined
}): React.JSX.Element | null {
  const theme = useAppTheme()
  const s = useThemedStyles(makeStyles)
  const { height } = useWindowDimensions()
  const [expanded, setExpanded] = useState(false)
  const [expandedIndices, setExpandedIndices] = useState<ReadonlySet<number>>(() => new Set())
  const ratio = useMemo(() => (todos ? todoCompletionRatio(todos) : 0), [todos])
  const fillStyle = useMemo(
    () => StyleSheet.create({ bar: { flex: ratio }, rest: { flex: Math.max(0, 1 - ratio) } }),
    [ratio],
  )

  if (todos === undefined || todos.length === 0) return null
  const progress = todoProgressLabel(todos)
  const hasIncomplete = todos.some((todo) => todo.status !== 'completed')

  const toggleRowWrap = (index: number): void => {
    setExpandedIndices((prev) => {
      const next = new Set(prev)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }

  const copyTask = (content: string): void => {
    void import('expo-clipboard')
      .then((clip) => clip.setStringAsync(content))
      .then(() => {
        tapFeedback()
        showSnackbar(message('todo.copiedToast'))
      })
  }

  const citeIncomplete = (): void => {
    if (!sessionId) return
    const citation = formatIncompleteTodosCitation(todos)
    if (citation === '') return
    const store = useComposerDraftStore.getState()
    const current = store.drafts[sessionId] ?? ''
    const next = current.trim() === '' ? `${citation}\n` : `${current.trimEnd()}\n\n${citation}\n`
    store.setDraft(sessionId, next)
    tapFeedback()
    showSnackbar(message('todo.citedToast'))
  }

  return (
    <View style={s.card}>
      <View style={s.progressTrack}>
        {ratio > 0 ? <View style={[s.progressFill, fillStyle.bar]} /> : null}
        {ratio < 1 ? <View style={fillStyle.rest} /> : null}
      </View>
      <View style={s.body}>
        <View style={s.headerRow}>
          <Pressable
            android_ripple={{ borderless: false }}
            accessibilityLabel={progress === undefined ? message('todo.title') : `${message('todo.title')} ${progress}`}
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            hitSlop={{ top: 6, bottom: 6 }}
            onPress={() => setExpanded((current) => !current)}
            style={({ pressed }) => [s.header, pressed && s.pressed]}
          >
            <View style={s.lead}>
              <NativeIcon name="checklist-outline" size={14} color={theme.colors.inkTertiary} />
            </View>
            <Text maxFontSizeMultiplier={1.4} style={s.title}>
              {message('todo.title')}
            </Text>
            {progress === undefined ? null : (
              <Text numberOfLines={1} style={s.progress}>
                {progress}
              </Text>
            )}
            <View style={s.chevron}>
              <NativeIcon
                name={expanded ? 'chevron-down-outline' : 'chevron-up-outline'}
                size={14}
                color={theme.colors.inkTertiary}
              />
            </View>
          </Pressable>
          {expanded && sessionId && hasIncomplete ? (
            <Pressable
              accessibilityLabel={message('todo.citeIncomplete')}
              accessibilityRole="button"
              hitSlop={6}
              onPress={citeIncomplete}
              style={({ pressed }) => [s.citePill, pressed && s.pressed]}
            >
              <Text style={s.citePillText}>{message('todo.citeIncomplete')}</Text>
            </Pressable>
          ) : null}
        </View>
        {expanded ? (
          <ScrollView
            style={[s.scroll, { maxHeight: Math.min(180, Math.round(height * (keyboardOpen ? 0.18 : 0.24))) }]}
            nestedScrollEnabled
          >
            <View style={s.list}>
              {todos.map((todo, index) => {
                const rowWrapped = expandedIndices.has(index)
                return (
                  <Pressable
                    key={`${index}-${todo.content}`}
                    onLongPress={() => copyTask(todo.content)}
                    onPress={() => toggleRowWrap(index)}
                    style={({ pressed }) => [s.item, rowWrapped && s.itemWrapped, pressed && s.pressed]}
                  >
                    <View accessibilityLabel={todoStatusLabel(todo.status)} accessibilityRole="image" style={s.glyph}>
                      <TodoMarker status={todo.status} />
                    </View>
                    <Text
                      numberOfLines={rowWrapped ? undefined : 1}
                      style={[s.content, todo.status === 'completed' && s.contentCompleted]}
                    >
                      {todo.content}
                    </Text>
                  </Pressable>
                )
              })}
            </View>
          </ScrollView>
        ) : null}
      </View>
    </View>
  )
}

/**
 * Draws one status marker at the sizes `StateDot` uses: the ongoing ring keeps
 * its 14pt box, and every solid state paints a 6pt core inside a 10pt slot.
 *
 * @param props - The task's lifecycle state.
 * @returns The ring or the solid dot.
 */
function TodoMarker({ status }: { status: TodoItem['status'] }): React.JSX.Element {
  const styles = useThemedStyles(makeStyles)
  if (status === 'in_progress') return <NativeRunningRing />
  return (
    <View style={[styles.markerDot, status === 'completed' ? styles.markerDotCompleted : styles.markerDotPending]} />
  )
}

const makeStyles = (theme: AppTheme) =>
  StyleSheet.create({
    card: {
      ...theme.elevation.card,
      backgroundColor: theme.colors.surfaceRaised,
      borderColor: theme.colors.borderHairline,
      borderWidth: StyleSheet.hairlineWidth,
      borderRadius: theme.radius.lg,
      overflow: 'hidden',
    },
    progressTrack: { backgroundColor: theme.colors.surfaceMuted, flexDirection: 'row', height: 2 },
    progressFill: { backgroundColor: theme.colors.success },
    body: { flexDirection: 'column', gap: 8, paddingHorizontal: 12, paddingVertical: 6 },
    markerDot: { borderRadius: 3, height: 6, width: 6 },
    markerDotCompleted: { backgroundColor: theme.colors.success },
    markerDotPending: { backgroundColor: theme.colors.inkFaint },
    headerRow: { alignItems: 'center', flexDirection: 'row', gap: 8, minWidth: 0 },
    header: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 10, minHeight: 36, minWidth: 0 },
    lead: { alignItems: 'center', justifyContent: 'center', width: 16 },
    title: { color: theme.colors.ink, flexShrink: 0, fontSize: 13, fontWeight: '500', lineHeight: 24 },
    progress: { color: theme.colors.inkTertiary, flex: 1, fontSize: 13, lineHeight: 20, minWidth: 0 },
    chevron: { alignItems: 'center', justifyContent: 'center' },
    citePill: {
      alignItems: 'center',
      backgroundColor: theme.colors.accentSoft,
      borderRadius: theme.radius.pill,
      justifyContent: 'center',
      minHeight: 30,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    citePillText: { color: theme.colors.accentText, fontSize: 11, fontWeight: '600', lineHeight: 15 },
    scroll: { maxHeight: 180 },
    list: { flexDirection: 'column', gap: 8 },
    item: { alignItems: 'center', flexDirection: 'row', gap: 10, minWidth: 0 },
    itemWrapped: { alignItems: 'flex-start' },
    glyph: { alignItems: 'center', height: 18, justifyContent: 'center', width: 16 },
    content: { color: theme.colors.inkMuted, flex: 1, fontSize: 13, lineHeight: 20, minWidth: 0 },
    contentCompleted: { color: theme.colors.inkTertiary },
    pressed: { opacity: 0.62 },
  })
