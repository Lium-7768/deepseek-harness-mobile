import { highlightCode, type CodeToken } from './code-highlighting'
import { isDiffFence } from './markdown-diff-fence'
import { parseWorkspaceInlineCodePath } from './markdown-inline-path'
import { NativeCodePreviewSheet, type CodePreviewTarget } from './native-code-preview-sheet'
import { NativeTablePreviewSheet } from './native-table-preview-sheet'
import { NativeDiffFence } from './native-diff-fence'
import { parseBlocksIncremental, type IncrementalMarkdownSnapshot } from '@/components/markdown-stream-cache'
import { tableLayout, markdownBlockGap, markdownLinkTarget, type Block } from '@/components/markdown-blocks'
import { tableToTsv } from '@/components/markdown-table-logic'
import { copyCodeLabel, copyTableLabel, measureCopy } from '@/components/copy-feedback'
import { tapFeedback } from '@/components/haptics'
import { NativeIcon } from '@/components/native-icon'
import { format, t as message } from '@/locale'
import { makeNativeMarkdownStyles } from '@/components/native-markdown-styles'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import { FIXED_GEOMETRY_FONT_CAP } from '@/theme/text-scale'
import * as Clipboard from 'expo-clipboard'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { useWindowDimensions, AccessibilityInfo, Linking, Pressable, ScrollView, Text, View } from 'react-native'
function wrapInlineCode(text: string): string {
  return text.replace(/([/_.:,;=?&-])/g, '$1\u200B')
}

function inline(
  text: string,
  key: string,
  styles: ReturnType<typeof makeNativeMarkdownStyles>,
  compact = false,
  onOpenWorkspacePath?: (path: string) => void,
): React.JSX.Element[] {
  const re = /(\[[^\]]+\]\([^\)]+\)|`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|_[^_]+_)/g
  const out: React.JSX.Element[] = []
  let cursor = 0
  let match: RegExpExecArray | null
  while ((match = re.exec(text))) {
    if (match.index > cursor) out.push(<Text key={`${key}-p-${cursor}`}>{text.slice(cursor, match.index)}</Text>)
    const token = match[0]
    if (token.startsWith('[')) {
      const link = markdownLinkTarget(token)
      const rawHref = /^\[[^\]]+\]\(([^)]+)\)$/.exec(token)?.[1]?.trim()
      const workspacePath =
        !link.url &&
        onOpenWorkspacePath !== undefined &&
        rawHref &&
        !/^[a-z][a-z0-9+.-]*:/i.test(rawHref) &&
        !rawHref.startsWith('#')
          ? rawHref.replace(/:\d+(?::\d+)?$/, '')
          : undefined
      const actionable = Boolean(link.url || workspacePath)
      out.push(
        <Text
          key={`${key}-l-${match.index}`}
          style={actionable ? (compact ? styles.compactLink : styles.link) : undefined}
          accessibilityRole={actionable ? 'link' : undefined}
          onPress={
            link.url
              ? () => {
                  void Linking.openURL(link.url!).catch(() =>
                    AccessibilityInfo.announceForAccessibility(message('markdown.openLinkFailed')),
                  )
                }
              : workspacePath
                ? () => onOpenWorkspacePath?.(workspacePath)
                : undefined
          }
        >
          {link.label}
        </Text>,
      )
    } else if (token.startsWith('`')) {
      const codeText = token.slice(1, -1)
      const parsedFile = onOpenWorkspacePath !== undefined ? parseWorkspaceInlineCodePath(codeText) : undefined
      out.push(
        <Text
          key={`${key}-c-${match.index}`}
          style={[
            compact ? styles.compactInlineCode : styles.inlineCode,
            parsedFile !== undefined && !compact ? styles.inlineCodeInteractive : null,
          ]}
          accessibilityRole={parsedFile !== undefined ? 'link' : undefined}
          accessibilityLabel={
            parsedFile !== undefined ? format('markdown.openFilePreview', { path: parsedFile.path }) : undefined
          }
          onPress={
            parsedFile !== undefined
              ? () => {
                  tapFeedback()
                  onOpenWorkspacePath?.(codeText.trim())
                }
              : undefined
          }
          onLongPress={
            parsedFile !== undefined
              ? () => {
                  tapFeedback()
                  void Clipboard.setStringAsync(parsedFile.path)
                }
              : undefined
          }
        >
          {wrapInlineCode(codeText)}
        </Text>,
      )
    } else if (token.startsWith('**') || token.startsWith('__'))
      out.push(
        <Text key={`${key}-b-${match.index}`} style={styles.bold}>
          {token.slice(2, -2)}
        </Text>,
      )
    else
      out.push(
        <Text key={`${key}-i-${match.index}`} style={styles.italic}>
          {token.slice(1, -1)}
        </Text>,
      )
    cursor = match.index + token.length
  }
  if (cursor < text.length) out.push(<Text key={`${key}-tail`}>{text.slice(cursor)}</Text>)
  return out.length ? out : [<Text key={`${key}-all`}>{text}</Text>]
}
export const NativeMarkdown = memo(function NativeMarkdown({
  markdown,
  onCopyCode,
  onOpenWorkspacePath,
  sessionId,
  variant = 'default',
}: {
  markdown: string
  onCopyCode?: (code: string) => void | Promise<void>
  onOpenWorkspacePath?: (path: string) => void
  sessionId?: string | undefined
  /** Compact mode mirrors desktop `MarkdownText.module.css .compact` for reasoning bodies. */
  variant?: 'default' | 'compact'
}): React.JSX.Element {
  const compact = variant === 'compact'
  const styles = useThemedStyles(makeNativeMarkdownStyles)
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)
  const [previewCode, setPreviewCode] = useState<CodePreviewTarget | undefined>(undefined)
  // The phone cannot show which lines a copy took, so the block names the count.
  const [copiedSize, setCopiedSize] = useState<string | undefined>(undefined)
  const [copyFailedIndex, setCopyFailedIndex] = useState<number | null>(null)
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (copyTimer.current !== null) clearTimeout(copyTimer.current)
    },
    [],
  )
  // Parsing is pure in `markdown`, so it runs once per answer rather than once
  // per render; a streamed message re-renders on every token.
  const streamCacheRef = useRef<IncrementalMarkdownSnapshot | undefined>(undefined)
  const blocks = useMemo(() => {
    const res = parseBlocksIncremental(markdown, streamCacheRef.current)
    streamCacheRef.current = res.snapshot
    return res.blocks
  }, [markdown])
  const copy = async (index: number, code: string): Promise<void> => {
    if (copiedIndex === index) return
    const label = copyCodeLabel(measureCopy(code).lines)
    try {
      if (onCopyCode) await onCopyCode(code)
      else await Clipboard.setStringAsync(code)
      tapFeedback()
      setCopiedIndex(index)
      setCopiedSize(label)
      setCopyFailedIndex(null)
      void AccessibilityInfo.announceForAccessibility(label)
      if (copyTimer.current !== null) clearTimeout(copyTimer.current)
      copyTimer.current = setTimeout(() => {
        copyTimer.current = null
        setCopiedIndex(null)
        setCopiedSize(undefined)
      }, 1200)
    } catch {
      setCopyFailedIndex(index)
      void AccessibilityInfo.announceForAccessibility(message('markdown.copyFailed'))
    }
  }
  return (
    <View style={styles.root}>
      {blocks.map((block, index) => {
        const spacing = { marginTop: markdownBlockGap(block, blocks[index - 1], compact) }
        const key = `md-${index}`
        if (block.kind === 'code') {
          const copied = copiedIndex === index
          const failed = copyFailedIndex === index
          // A `diff`/`patch` fence is a change to read line by line, not code to
          // highlight: the marker column carries the meaning.
          if (isDiffFence(block.language))
            return (
              <NativeDiffFence
                key={key}
                copied={copied}
                draftScope={sessionId}
                copiedSize={copied === true ? copiedSize : undefined}
                failed={failed}
                onCopy={() => void copy(index, block.text)}
                spacing={spacing.marginTop}
                text={block.text}
              />
            )
          return (
            <NativeCodeBlock
              key={key}
              compact={compact}
              spacing={spacing.marginTop}
              copied={copied}
              copiedSize={copied === true ? copiedSize : undefined}
              failed={failed}
              language={block.language}
              onCopy={() => void copy(index, block.text)}
              onExpand={() => setPreviewCode({ code: block.text, language: block.language })}
              text={block.text}
              unclosed={block.unclosed === true}
            />
          )
        }
        const content = block.kind === 'list' ? [] : inline(block.text, key, styles, compact, onOpenWorkspacePath)
        if (block.kind === 'heading')
          return (
            <Text
              key={key}
              selectable
              style={[
                compact ? styles.compactHeading : styles.heading,
                spacing,
                compact
                  ? null
                  : block.level === 1
                    ? styles.h1
                    : block.level === 2
                      ? styles.h2
                      : block.level === 3
                        ? styles.h3
                        : styles.h4,
              ]}
            >
              {content}
            </Text>
          )
        if (block.kind === 'rule') return <View key={key} style={[styles.rule, spacing]} />
        if (block.kind === 'quote')
          return (
            <View key={key} style={[styles.quote, compact && styles.compactQuote, spacing]}>
              <Text selectable style={compact ? styles.compactQuoteText : styles.quoteText}>
                {content}
              </Text>
            </View>
          )
        if (block.kind === 'list')
          return (
            <View key={key} style={[compact ? styles.compactList : styles.list, spacing]}>
              {(block.items ?? []).map((item, itemIndex) => (
                <View key={`${key}-${itemIndex}`} style={styles.listRow}>
                  <Text style={compact ? styles.compactMarker : styles.marker}>{item.marker}</Text>
                  <Text selectable style={[compact ? styles.compactBody : styles.body, styles.listBody]}>
                    {inline(item.text, `${key}-${itemIndex}`, styles, compact, onOpenWorkspacePath)}
                  </Text>
                </View>
              ))}
            </View>
          )
        if (block.kind === 'table')
          return (
            <View key={key} style={spacing}>
              <NativeTable
                block={block}
                compact={compact}
                onOpenWorkspacePath={onOpenWorkspacePath}
                sessionId={sessionId}
                styles={styles}
              />
            </View>
          )
        return (
          <Text key={key} selectable style={[compact ? styles.compactBody : styles.body, spacing]}>
            {content}
          </Text>
        )
      })}
      <NativeCodePreviewSheet onClose={() => setPreviewCode(undefined)} sessionId={sessionId} target={previewCode} />
    </View>
  )
})
/**
 * Renders one markdown table.
 *
 * The desktop's table keeps `border-collapse` rows separated by hairline rules
 * (`MarkdownText.module.css .tableScroll`): a header row on `border-l3`, body
 * rows on `border-l2`, `10px 16px` cells with no leading pad on the first column
 * and no trailing pad on the last. A table narrower than four columns fills the
 * column; a wider one keeps a readable cell floor and scrolls sideways.
 *
 * @param props - The parsed table and the shared markdown styles.
 * @returns The rendered table.
 */
function NativeTable({
  block,
  compact = false,
  onOpenWorkspacePath,
  sessionId,
  styles,
}: {
  block: Block
  compact?: boolean
  onOpenWorkspacePath?: (path: string) => void
  sessionId?: string
  styles: ReturnType<typeof makeNativeMarkdownStyles>
}): React.JSX.Element {
  const theme = useAppTheme()
  const header = block.header ?? []
  const rows = block.rows ?? []
  const [copied, setCopied] = useState(false)
  const [expandedOpen, setExpandedOpen] = useState(false)
  const [failed, setFailed] = useState(false)
  const [copiedSize, setCopiedSize] = useState<string | undefined>(undefined)
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (copyTimer.current !== null) clearTimeout(copyTimer.current)
    },
    [],
  )
  // One press copies the whole table: dragging cell by cell is the only alternative,
  // and a TSV block pastes into a spreadsheet as real columns.
  const copyTable = async (): Promise<void> => {
    if (copied) return
    // The count names what reached the clipboard, and the header is one of its lines.
    const label = copyTableLabel({
      rows: rows.length + 1,
      columns: Math.max(header.length, ...rows.map((row) => row.length)),
    })
    try {
      await Clipboard.setStringAsync(tableToTsv({ header, rows }))
      tapFeedback()
      setCopied(true)
      setFailed(false)
      setCopiedSize(label)
      void AccessibilityInfo.announceForAccessibility(label)
      if (copyTimer.current !== null) clearTimeout(copyTimer.current)
      copyTimer.current = setTimeout(() => {
        copyTimer.current = null
        setCopied(false)
        setCopiedSize(undefined)
      }, 1200)
    } catch {
      setFailed(true)
      void AccessibilityInfo.announceForAccessibility(message('markdown.copyFailed'))
    }
  }
  const { width, fontScale } = useWindowDimensions()
  const layout = tableLayout(block)
  const { align, columns } = layout
  const fills = layout.fills && (columns === 1 || (width - 40) / Math.max(1, fontScale) >= columns * 120)
  const cellStyle = (column: number): object[] => {
    const side = align[column]
    const edges: object[] = []
    if (column === 0) edges.push(styles.tableCellFirst)
    if (column === columns - 1) edges.push(styles.tableCellLast)
    if (columns === 1) edges.push(styles.tableCellOnly)
    return [
      styles.tableCell,
      ...(compact ? [styles.compactTableCell] : []),
      fills ? styles.tableCellFill : styles.tableCellScroll,
      side === 'center' ? styles.tableCenter : side === 'right' ? styles.tableRight : styles.tableLeft,
      ...edges,
    ]
  }
  const cells = (row: string[], rowKey: string, heading: boolean): React.JSX.Element[] =>
    Array.from({ length: columns }, (_, column) => (
      <View key={`${rowKey}-${column}`} style={cellStyle(column)}>
        <Text
          maxFontSizeMultiplier={FIXED_GEOMETRY_FONT_CAP}
          selectable
          style={
            compact
              ? heading
                ? styles.compactTableHeadText
                : styles.compactTableText
              : heading
                ? styles.tableHeadText
                : styles.tableText
          }
        >
          {inline(row[column] ?? '', `${rowKey}-${column}`, styles, compact, onOpenWorkspacePath)}
        </Text>
      </View>
    ))
  const table = (
    <View style={[styles.table, fills ? styles.tableFill : null]}>
      <View style={[styles.tableRow, styles.tableHeadRow]}>{cells(header, 'head', true)}</View>
      {rows.map((row, rowIndex) => (
        <View key={`row-${rowIndex}`} style={styles.tableRow}>
          {cells(row, `row-${rowIndex}`, false)}
        </View>
      ))}
    </View>
  )
  // A filling table shares the column width, so its cells wrap. A scrollable one
  // needs its natural width: a horizontal scroll view hands its content unbounded
  // width, which would collapse the wrapping cells instead of dividing the row.
  const body = fills ? (
    table
  ) : (
    <View style={styles.tableScrollWrap}>
      <ScrollView horizontal showsHorizontalScrollIndicator style={styles.tableScroll}>
        {table}
      </ScrollView>
    </View>
  )
  const canExpand = !fills || rows.length > 6
  return (
    <View style={styles.tableCard}>
      <View style={styles.tableActions}>
        {copiedSize === undefined ? null : (
          <Text ellipsizeMode="tail" numberOfLines={1} style={styles.tableCopySize}>
            {copiedSize}
          </Text>
        )}
        {canExpand ? (
          <Pressable
            android_ripple={{ borderless: false }}
            accessibilityRole="button"
            accessibilityLabel={message('markdown.expandTable')}
            hitSlop={8}
            onPress={() => {
              tapFeedback()
              setExpandedOpen(true)
            }}
            style={styles.tableCopy}
          >
            <NativeIcon color={theme.colors.inkMuted} name="chevrons-up-down-outline" size={14} />
          </Pressable>
        ) : null}
        <Pressable
          android_ripple={{ borderless: false }}
          accessibilityRole="button"
          accessibilityLabel={copied ? (copiedSize ?? message('markdown.tableCopied')) : message('markdown.copyTable')}
          accessibilityState={{ selected: copied }}
          hitSlop={8}
          onPress={() => void copyTable()}
          style={styles.tableCopy}
        >
          <NativeIcon
            name={copied ? 'check-outline' : 'copy-outline'}
            size={14}
            color={copied ? theme.colors.success : failed ? theme.colors.danger : theme.colors.inkMuted}
          />
        </Pressable>
      </View>
      {body}
      {canExpand ? (
        <NativeTablePreviewSheet
          block={block}
          onClose={() => setExpandedOpen(false)}
          open={expandedOpen}
          sessionId={sessionId}
        />
      ) : null}
    </View>
  )
}

/** While an unclosed fence is actively streaming past 1.2k chars, defer full AST highlighting until the closing fence lands. */
const STREAMING_HIGHLIGHT_CHAR_LIMIT = 160

function NativeCodeBlock({
  compact = false,
  copied,
  copiedSize,
  failed,
  spacing,
  language,
  onCopy,
  onExpand,
  text,
  unclosed = false,
}: {
  compact?: boolean
  copied: boolean
  /** Localized copy confirmation naming the moved line count. */
  copiedSize?: string
  spacing: number
  failed: boolean
  language?: string
  onCopy: () => void
  onExpand?: (() => void) | undefined
  text: string
  unclosed?: boolean
}): React.JSX.Element {
  const theme = useAppTheme()
  const styles = useThemedStyles(makeNativeMarkdownStyles)
  const [expanded, setExpanded] = useState(false)
  // Matches desktop `CodeBlock.tsx` (`localWrapped = true`): long lines wrap by default
  // so mobile readers can read commands without sideways scrolling, while the toggle still
  // switches to horizontal scroll when column alignment matters.
  const [wrapped, setWrapped] = useState(true)
  const tokens = useMemo(
    () => (unclosed && text.length > STREAMING_HIGHLIGHT_CHAR_LIMIT ? [{ text }] : highlightCode(text, language)),
    [language, text, unclosed],
  )
  const lineCount = text.split('\n').length
  const collapsible = lineCount > 16
  return (
    <View style={[styles.codeCard, { marginTop: spacing }]}>
      <View style={styles.codeHeader}>
        <Text style={styles.codeLanguage}>{language || message('markdown.code')}</Text>
        {/* `CodeToolbar .actions`: trailing controls stay grouped on the right edge
            instead of spacing evenly across the header. */}
        <View style={styles.codeActions}>
          {copiedSize === undefined ? null : (
            <Text ellipsizeMode="tail" numberOfLines={1} style={styles.copySize}>
              {copiedSize}
            </Text>
          )}
          {onExpand !== undefined && !compact && (lineCount >= 8 || text.length >= 240) ? (
            <Pressable
              android_ripple={{ borderless: false }}
              accessibilityRole="button"
              accessibilityLabel={message('markdown.expandCodeFullscreen')}
              hitSlop={8}
              onPress={onExpand}
              style={styles.copyButton}
            >
              <NativeIcon name="chevrons-up-down-outline" size={14} color={theme.colors.inkMuted} />
            </Pressable>
          ) : null}
          <Pressable
            android_ripple={{ borderless: false }}
            accessibilityRole="button"
            accessibilityLabel={wrapped ? message('markdown.unwrapCode') : message('markdown.wrapCode')}
            accessibilityState={{ selected: wrapped }}
            hitSlop={8}
            onPress={() => setWrapped((value) => !value)}
            style={styles.copyButton}
          >
            <NativeIcon
              name={wrapped ? 'nowrap-fill' : 'wrap-fill'}
              size={14}
              color={wrapped ? theme.colors.ink : theme.colors.inkMuted}
            />
          </Pressable>
          <Pressable
            android_ripple={{ borderless: false }}
            accessibilityRole="button"
            accessibilityLabel={
              copied
                ? (copiedSize ?? message('markdown.copied'))
                : failed
                  ? message('markdown.copyFailedTitle')
                  : message('markdown.copyCode')
            }
            hitSlop={8}
            onPress={onCopy}
            style={styles.copyButton}
          >
            <NativeIcon
              name={copied ? 'check-outline' : 'copy-outline'}
              size={14}
              color={copied ? theme.colors.codeSuccess : failed ? theme.colors.danger : theme.colors.inkMuted}
            />
          </Pressable>
        </View>
      </View>
      {wrapped ? (
        <View style={collapsible ? styles.codeBodyCollapsible : styles.codeBody}>
          <Text
            selectable
            numberOfLines={collapsible && !expanded ? 16 : undefined}
            style={[styles.codeText, compact && styles.compactCodeText]}
          >
            {compact
              ? text
              : tokens.map((token, index) => (
                  <Text key={index} style={codeTokenStyle(styles, token.kind)}>
                    {token.text}
                  </Text>
                ))}
          </Text>
        </View>
      ) : (
        <ScrollView
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator
          contentContainerStyle={collapsible ? styles.codeBodyCollapsible : styles.codeBody}
        >
          <Text
            selectable
            numberOfLines={collapsible && !expanded ? 16 : undefined}
            style={[styles.codeText, compact && styles.compactCodeText]}
          >
            {compact
              ? text
              : tokens.map((token, index) => (
                  <Text key={index} style={codeTokenStyle(styles, token.kind)}>
                    {token.text}
                  </Text>
                ))}
          </Text>
        </ScrollView>
      )}
      {collapsible && !expanded ? (
        // `numberOfLines` clips silently, so a reader would otherwise believe the block
        // ends at the fold. The count is what the fold hides, not the total.
        <Text style={styles.codeHiddenHint}>{format('markdown.hiddenLines', { count: lineCount - 16 })}</Text>
      ) : null}
      {collapsible ? (
        <Pressable
          android_ripple={{ borderless: false }}
          accessibilityRole="button"
          accessibilityLabel={expanded ? message('markdown.collapseBlock') : message('markdown.expandBlock')}
          onPress={() => setExpanded((value) => !value)}
          style={styles.codeToggle}
        >
          <Text style={styles.codeToggleText}>
            {expanded ? message('markdown.collapse') : format('markdown.expandAll', { count: lineCount })}
          </Text>
          <NativeIcon
            name={expanded ? 'chevron-up-outline' : 'chevron-down-outline'}
            size={15}
            color={theme.colors.codeInteractive}
          />
        </Pressable>
      ) : null}
    </View>
  )
}

function codeTokenStyle(styles: ReturnType<typeof makeNativeMarkdownStyles>, kind: CodeToken['kind']) {
  switch (kind) {
    case 'keyword':
      return styles.tokenKeyword
    case 'string':
      return styles.tokenString
    case 'comment':
      return styles.tokenComment
    case 'constant':
      return styles.tokenConstant
    case 'function':
      return styles.tokenFunction
    case 'parameter':
      return styles.tokenParameter
    default:
      return styles.tokenPlain
  }
}
