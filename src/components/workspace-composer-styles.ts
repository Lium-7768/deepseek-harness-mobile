import type { AppTheme } from '@/theme'
import { MONOSPACE_FONT } from '@/theme/platform'
import { StyleSheet } from 'react-native'

export const makeWorkspaceComposerStyles = (theme: AppTheme) =>
  StyleSheet.create({
    // `wqMmtW_root`: the card and the dock share one column with 6px between,
    // 16px side clearance and 4px below.
    wrap: { backgroundColor: theme.colors.canvas, paddingBottom: 4, paddingHorizontal: theme.spacing.lg },
    // `--dsh-composer-card-max-width` caps the column at the chat width plus 32
    // (clamp 680..880 + 32 = 912); a phone never reaches it, a tablet would.
    constrained: { alignSelf: 'center', maxWidth: 912, width: '100%' },
    stack: { flexDirection: 'column', gap: 6 },
    footer: { flexDirection: 'column' },
    // `ComposerAttachments .rail`: `2px 10px 0` with a -6 bottom pull, so the
    // thumbnails sit closer to the draft than the card's own 12px gap.
    previewRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 10,
      marginBottom: -6,
      paddingHorizontal: 10,
      paddingTop: 2,
    },
    // The encoded size sits at the end of the rail, level with the thumbnails' baseline:
    // it answers the only question a phone can raise about an attachment before sending.
    previewSize: {
      alignSelf: 'center',
      color: theme.colors.inkMuted,
      fontFamily: MONOSPACE_FONT,
      fontSize: 11,
      lineHeight: 16,
    },
    // `AttachmentRail .item` / `.thumbnail`: 64 square on r20.
    preview: { height: 64, position: 'relative', width: 64 },
    previewImage: {
      backgroundColor: theme.colors.interactiveHover,
      borderColor: theme.colors.borderL2,
      borderRadius: theme.radius.xl,
      borderWidth: StyleSheet.hairlineWidth,
      height: 64,
      width: 64,
    },
    // `AttachmentRail .remove`: an 18pt circle inset 4 from the corner, with no
    // ring of its own; the contrast fill carries it over any photo.
    removePreview: {
      alignItems: 'center',
      backgroundColor: theme.colors.controlOnMedia,
      borderRadius: theme.radius.pill,
      height: 18,
      justifyContent: 'center',
      position: 'absolute',
      right: 4,
      top: 4,
      width: 18,
    },
    // `wqMmtW_card`: r28, `8px 0 0` top pad, 12px between the draft and the
    // control row, a white fill above the canvas, and the elevation hairline
    // instead of a drawn border (`--dsw-elevation-stroke-color: border-l2`).
    card: {
      backgroundColor: theme.colors.surfaceRaised,
      borderRadius: theme.radius.panel,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.borderL2,
      flexDirection: 'column',
      gap: 12,
      paddingTop: 8,
      ...theme.elevation.card,
    },
    // Native text focus strengthens the existing hairline without changing geometry.
    cardFocused: { borderColor: theme.colors.ghostActiveBorder },
    // `wqMmtW_input`: 16/24, `4px 8px 0 14px`, a 36pt docked floor.
    // `InputBar .input`: `4px 8px 0 14px` — the right pad is 8, and the draft's
    // scrollport owns the extra 4px of trailing room on the Web.
    input: {
      color: theme.colors.ink,
      fontSize: 16,
      lineHeight: 24,
      minHeight: 36,
      paddingBottom: 0,
      paddingLeft: 14,
      paddingRight: 8,
      paddingTop: 4,
    },
    // Desktop compact row: gap 12, `2px 8px 6px`; touch insets extend beyond 28pt controls.
    controlRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 12,
      flexWrap: 'nowrap',
      justifyContent: 'space-between',
      minWidth: 0,
      paddingBottom: 6,
      paddingHorizontal: 8,
      paddingTop: 2,
    },
    // Desktop 32pt circle; hitSlop={8} provides a 48pt native touch target.
    add: {
      alignItems: 'center',
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: theme.radius.pill,
      height: 32,
      flexShrink: 0,
      justifyContent: 'center',
      width: 32,
    },
    iconDisabled: { opacity: 0.5 },
    // `wqMmtW_tools` / `wqMmtW_modes`: 8px apart inside the left cluster.
    tools: { alignItems: 'center', flexDirection: 'row', flexShrink: 0, gap: 8, minWidth: 0 },
    permissionWarningChip: {
      alignItems: 'center',
      backgroundColor: theme.colors.warningSoft,
      borderColor: theme.colors.warning,
      borderRadius: theme.radius.pill,
      borderWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      gap: 4,
      minHeight: 28,
      paddingHorizontal: 8,
    },
    permissionWarningText: { color: theme.colors.warningText, fontSize: 12, fontWeight: '500', lineHeight: 16 },
    // `wqMmtW_trailing`: model + send, 8px apart, pinned to the right edge.
    // The trailing cluster gives way before the icon triggers do: the model name
    // ellipsizes (effort first, `ModelSelect .triggerEffort`), while the access
    // and mode controls keep their native touch bounds.
    trailing: { alignItems: 'center', justifyContent: 'flex-end', flexDirection: 'row', flex: 1, gap: 8, minWidth: 0 },
    // Desktop 28pt selectors, with vertical hitSlop={8} for a 44pt touch target; `0 4px 0 8px`,
    // r8, 4px between the glyph, labels and chevron.
    tool: {
      alignItems: 'center',
      backgroundColor: 'transparent',
      borderRadius: theme.radius.control,
      flexDirection: 'row',
      flexShrink: 1,
      gap: 4,
      minHeight: 28,
      minWidth: 0,
      paddingLeft: 8,
      paddingRight: 4,
    },
    // With its label hidden the trigger holds only two 14pt glyphs, so it must
    // not be the row's shrink sink: a long model name would squeeze it to the
    // glyph alone and clip the chevron. The model trigger shrinks instead
    // (`ModelSelect .triggerEffort` does the same on the Web).
    disabledTool: {
      alignItems: 'center',
      backgroundColor: 'transparent',
      borderRadius: theme.radius.control,
      flexDirection: 'row',
      flexShrink: 0,
      gap: 4,
      minHeight: 28,
      opacity: 0.5,
      paddingLeft: 8,
      paddingRight: 4,
    },
    // Both triggers print 13/500 in label-secondary; only the model name steps
    // down to 400 and its effort value takes the caption tone.
    modelControl: {
      flexShrink: 1,
      maxWidth: 360,
    },
    modelText: { color: theme.colors.inkMuted, flexShrink: 1, fontSize: 13, fontWeight: '400', lineHeight: 20 },
    // `.triggerEffort` shrinks 1000× so it ellipsizes away before the name does.
    effortText: { color: theme.colors.inkMuted, flexShrink: 1000, fontSize: 13, lineHeight: 20, minWidth: 0 },
    // `wqMmtW_primary`: a 32pt circle on the info fill, lifted 2px against the row.
    send: {
      alignItems: 'center',
      backgroundColor: theme.colors.accent,
      borderRadius: theme.radius.pill,
      height: theme.chrome.sendButton,
      flexShrink: 0,
      justifyContent: 'center',
      transform: [{ translateY: -2 }],
      width: theme.chrome.sendButton,
    },
    // The desktop dims the same accent circle instead of recolouring it
    // (ui-conversation InputBar: `.primary:disabled { opacity: .4 }`).
    sendDisabled: { backgroundColor: theme.colors.accent, opacity: 0.4 },
    pressed: { opacity: 0.62 },
  })
