import { codeTokenColor } from '@/components/code-highlighting'
import type { AppTheme } from '@/theme'
import { MONOSPACE_FONT } from '@/theme/platform'
import { StyleSheet } from 'react-native'

export const makeNativeMarkdownStyles = (theme: AppTheme) =>
  StyleSheet.create({
    tokenPlain: { color: codeTokenColor(theme) },
    tokenKeyword: { color: codeTokenColor(theme, 'keyword') },
    tokenString: { color: codeTokenColor(theme, 'string') },
    tokenComment: { color: codeTokenColor(theme, 'comment') },
    tokenConstant: { color: codeTokenColor(theme, 'constant') },
    tokenFunction: { color: codeTokenColor(theme, 'function') },
    tokenParameter: { color: codeTokenColor(theme, 'parameter') },
    // Block spacing follows MarkdownText.module.css: 16px between blocks, 32/16
    // around h1–h3, 16/16 around h4, and 6px between list entries.
    root: { minWidth: 0 },
    body: {
      color: theme.colors.ink,
      flexShrink: 1,
      // The desktop sets message text from `--dsh-content-font-size` (14px on a 24px line);
      // `body` carries that same step here.
      fontSize: theme.typography.body,
      lineHeight: theme.typography.lineMessage,
    },
    heading: { color: theme.colors.ink, fontWeight: '600' },
    h1: { fontSize: 21, lineHeight: 30 },
    h2: { fontSize: 19, lineHeight: 28 },
    h3: { fontSize: 18, lineHeight: 26 },
    // h4–h6 share the body size at 600 (gradient-shadow-text `markdown-h4`).
    h4: { fontSize: theme.typography.message, fontWeight: '600', lineHeight: theme.typography.lineMessage },
    bold: { fontWeight: '600' },
    italic: { fontStyle: 'italic' },
    // Links are the desktop's `--dsw-alias-link`, medium, and undecorated.
    link: { color: theme.colors.accent, fontWeight: '500' },
    inlineCode: {
      backgroundColor: theme.colors.codeInline,
      borderColor: theme.colors.borderHairline,
      borderRadius: theme.radius.sm,
      borderWidth: StyleSheet.hairlineWidth,
      fontFamily: MONOSPACE_FONT,
      fontSize: 12,
      paddingHorizontal: 5,
    },
    inlineCodeInteractive: {
      backgroundColor: theme.colors.accentSoft,
      borderColor: theme.colors.borderStrong,
      color: theme.colors.accentText,
    },
    quote: {
      borderLeftColor: theme.colors.quoteBorder,
      borderLeftWidth: 2,
      paddingLeft: 14,
    },
    quoteText: { color: theme.colors.inkMuted, fontStyle: 'italic', lineHeight: theme.typography.lineMessage },
    list: { gap: 6 },
    listRow: { alignItems: 'flex-start', flexDirection: 'row', gap: 6, width: '100%' },
    listBody: { flex: 1, minWidth: 0 },
    // The desktop's markers are `label-secondary`, on the body line.
    marker: {
      color: theme.colors.inkMuted,
      fontSize: theme.typography.body,
      lineHeight: theme.typography.lineMessage,
      minWidth: 12,
    },
    rule: {
      backgroundColor: theme.colors.borderL2,
      height: StyleSheet.hairlineWidth,
    },
    // CodeBlock.module.css: 16px radius, a 9/14 banner strip, and a 16px body.
    codeCard: { backgroundColor: theme.colors.codeBackground, borderRadius: theme.radius.lg, overflow: 'hidden' },
    // `CodeCard.module.css .header`: 10px 18px 8px 22px, so the banner's label sits
    // 22 from the card's left edge and its action 18 from the right.
    codeHeader: {
      alignItems: 'center',
      backgroundColor: theme.colors.codeBanner,
      flexDirection: 'row',
      gap: 12,
      justifyContent: 'space-between',
      paddingBottom: 8,
      paddingLeft: 22,
      paddingRight: 18,
      paddingTop: 10,
    },
    codeActions: { alignItems: 'center', flexDirection: 'row', flexShrink: 1, gap: 4, minWidth: 0 },
    // `CodeCard.module.css .language`: the banner label is label-tertiary, not the code's
    // own foreground; the copy action beside it is label-secondary.
    codeLanguage: {
      color: theme.colors.inkTertiary,
      fontFamily: MONOSPACE_FONT,
      fontSize: 11,
      fontWeight: '400',
      lineHeight: 18,
    },
    copyButton: {
      alignItems: 'center',
      height: 24,
      justifyContent: 'center',
      width: 24,
    },
    // The confirmation shares the header's 24pt row, so the card height is unchanged
    // while the size comes and goes.
    copySize: { color: theme.colors.inkMuted, flexShrink: 1, fontSize: 11, lineHeight: 24, marginRight: 4 },
    // `CodeCard.module.css .body`: 6px 22px 20px, aligning its leading text edge with
    // the header's 22px inset and keeping the last line clear of the rounded bottom.
    codeBody: { paddingBottom: 20, paddingHorizontal: 22, paddingTop: 6 },
    codeBodyCollapsible: { paddingBottom: 6, paddingHorizontal: 22, paddingTop: 6 },
    codeText: {
      color: theme.colors.codeForeground,
      flexShrink: 0,
      fontFamily: MONOSPACE_FONT,
      // `--dsw-font-markdown-code-block`: 11px on a 19px line.
      fontSize: 11,
      lineHeight: 19,
      minWidth: 0,
    },
    codeToggle: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 4,
      justifyContent: 'center',
      minHeight: theme.touch.minTarget,
    },
    codeHiddenHint: {
      color: theme.colors.inkMuted,
      fontSize: 12,
      lineHeight: 18,
      paddingHorizontal: 22,
      paddingTop: 4,
    },
    codeToggleText: { color: theme.colors.accent, fontSize: 12, fontWeight: '500' },
    // `MarkdownText.module.css .tableScroll`: the wrapper clips, and a table
    // narrower than four columns fills the column.
    tableCard: { minWidth: 0 },
    // The control owns a row above the grid, the way a code block owns its header: a
    // floating corner button covered the last column's header text.
    tableActions: { alignItems: 'center', flexDirection: 'row', gap: 6, justifyContent: 'flex-end', minHeight: 22 },
    tableCopy: {
      alignItems: 'center',
      borderRadius: theme.radius.sm,
      height: 22,
      justifyContent: 'center',
      width: 22,
    },
    tableCopySize: { color: theme.colors.inkMuted, flexShrink: 1, fontSize: 11, lineHeight: 22 },
    tableScroll: { flexGrow: 0, maxWidth: '100%' },
    tableScrollWrap: {
      borderColor: theme.colors.borderHairline,
      borderRadius: theme.radius.sm,
      borderWidth: StyleSheet.hairlineWidth,
      overflow: 'hidden',
      paddingHorizontal: 6,
    },
    table: { flexDirection: 'column' },
    tableFill: { alignSelf: 'stretch' },
    tableRow: { flexDirection: 'row' },
    // Header cells sit on a `border-l3` rule; body cells on `border-l2`.
    tableHeadRow: { borderBottomColor: theme.colors.borderL3, borderBottomWidth: StyleSheet.hairlineWidth },
    tableCell: {
      borderBottomColor: theme.colors.borderL2,
      borderBottomWidth: StyleSheet.hairlineWidth,
      justifyContent: 'center',
      paddingHorizontal: 16,
      paddingVertical: 10,
    },
    tableCellFill: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 100 },
    // A scrollable table keeps its natural width with the desktop's cell floor.
    tableCellScroll: { flexGrow: 0, flexShrink: 0, width: 140 },
    tableCellFirst: { paddingLeft: 0 },
    tableCellLast: { paddingRight: 0 },
    tableCellOnly: { paddingRight: 16 },
    tableLeft: { alignItems: 'flex-start' },
    tableCenter: { alignItems: 'center' },
    tableRight: { alignItems: 'flex-end' },
    // Desktop `MarkdownText.module.css` prints a cell with `--dsw-font-markdown-table`
    // (500 13px/22px for `th`, 400 13px/22px for `td`), one step below the 15px body.
    // The phone's body is 14, so the table keeps the same one-step gap at 13.
    tableHeadText: { color: theme.colors.ink, fontSize: 13, fontWeight: '500', lineHeight: 22 },
    tableText: { color: theme.colors.ink, fontSize: 13, lineHeight: 22 },
    // Desktop `MarkdownText.module.css .compact`: 13/20 tertiary body for expanded reasoning.
    compactBody: { color: theme.colors.inkTertiary, flexShrink: 1, fontSize: 13, lineHeight: 20 },
    compactHeading: { color: theme.colors.inkTertiary, fontSize: 13, fontWeight: '600', lineHeight: 20 },
    compactLink: { color: theme.colors.inkTertiary, textDecorationLine: 'underline' },
    compactInlineCode: {
      backgroundColor: theme.colors.codeInline,
      borderRadius: theme.radius.xs,
      color: theme.colors.inkTertiary,
      fontFamily: MONOSPACE_FONT,
      fontSize: 13,
      paddingHorizontal: 3,
    },
    compactQuote: { paddingLeft: 8 },
    compactQuoteText: { color: theme.colors.inkTertiary, fontSize: 13, lineHeight: 20 },
    compactList: { gap: 2 },
    compactMarker: { color: theme.colors.inkTertiary, fontSize: 13, lineHeight: 20, minWidth: 12 },
    compactCodeText: { color: theme.colors.inkTertiary },
    compactTableCell: { paddingHorizontal: 8, paddingVertical: 4 },
    compactTableHeadText: { color: theme.colors.inkTertiary, fontSize: 13, fontWeight: '600', lineHeight: 20 },
    compactTableText: { color: theme.colors.inkTertiary, fontSize: 13, lineHeight: 20 },
  })
