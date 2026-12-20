import { attachmentBytes, formatAttachmentBytes } from '@/components/attachment-policy'
import { tapFeedback } from '@/components/haptics'
import { composerLayout } from '@/components/native-layout'
import { useComposerAttachments } from '@/components/use-composer-attachments'
import { WorkspaceComposerMenus } from '@/components/workspace-composer-menus'
import { makeWorkspaceComposerStyles } from '@/components/workspace-composer-styles'
import { catalogModelLabel, selectedCatalogModel } from '@/components/session-selection-logic'
import { NativeDraftImagePreviewSheet } from '@/components/native-draft-image-preview-sheet'
import { NativeIcon } from '@/components/native-icon'
import type { NativeMenuGroup, NativeMenuNotice } from '@/components/native-menu-panel'
import { showSnackbar } from '@/state/snackbar'
import { NativePlanChip } from '@/components/native-plan-chip'
import type { PlanState } from '@/components/plan-logic'
import { reasoningEffortLabel } from '@/components/model-picker-logic'
import {
  agentPresetLabel,
  agentPresetName,
  composerInputPolicy,
  composerPrimaryAction,
  permissionDescription,
  permissionLabel,
} from '@/components/session-composer-logic'
import { format, t as message } from '@/locale'
import { useComposerDraftStore } from '@/state/composer-drafts'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import type {
  MobileAgentPresetEntry,
  MobileSessionModelsPayload,
  MobileCommandDescriptor,
  MobileModelSelection,
  MobilePermissionSelect,
  MobilePromptContent,
  MobileReferencePayload,
  MobileSkillDescriptor,
} from '@/types/mobile'
import { Image } from 'expo-image'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, Text, TextInput, View, useWindowDimensions } from 'react-native'

type Props = {
  variant?: 'hero' | 'docked'
  /** Delivery mode for a prompt sent while the agent is running. */
  busyEnter?: 'queue' | 'steer'
  draftScope?: string
  agentPreset?: string
  /** True when the desktop reports a continuable failed or max-tokens turn. */
  canContinue?: boolean
  cancelling?: boolean
  continuing?: boolean
  disabled?: boolean
  /** The event stream is down: drafting stays open, sending does not. */
  offline?: boolean
  /** Rendered below the card, inside the same bottom padding (the Web's `.dock`). */
  footer?: React.ReactNode
  /** Context strip docked immediately above the input card. */
  header?: React.ReactNode
  model?: MobileModelSelection
  onCancel?: () => void
  /** Continues a failed or truncated turn from an empty composer. */
  onContinue?: () => void
  /** Executes `/plan off` directly through desktop `commands/execute` when provided. */
  onExitPlan?: () => Promise<void>
  /** Opens the goal surface; omission hides that menu row. */
  onOpenGoal?: () => void
  /** Commits one permission preset; omission locks the picker. */
  onSelectPermission?: (preset: string) => void | Promise<void>
  /** Commits one Agent preset; omission hides the mode picker. */
  onSelectMode?: (agentPreset: string) => void | Promise<void>
  /** Commits one model route; omission means this session has no model route. */
  onSelectModel?: (selection: MobileModelSelection) => void | Promise<void>
  onSend: (content: MobilePromptContent) => void | Promise<void>
  /** Agent presets the mode picker offers; omitted while the catalog loads. */
  presets?: MobileAgentPresetEntry[]
  /** Provider/model catalog the model picker offers. */
  modelCatalog?: MobileSessionModelsPayload
  modelCatalogError?: boolean
  modelCatalogLoading?: boolean
  onRetryModels?: () => Promise<unknown>
  selectionPending?: boolean
  /** `true` while the permission projection is missing or the session is busy. */
  permissionLocked?: boolean
  permissions?: MobilePermissionSelect
  /** The session's `plan` projection; omission hides the plan chip. */
  plan?: PlanState
  /** Slash commands the `/` trigger menu offers; omission keeps the menu shut. */
  commands?: MobileCommandDescriptor[]
  /** User-invocable skills the `/` trigger menu offers beside the commands. */
  skills?: MobileSkillDescriptor[]
  /** Resolves `@` candidates for one query; omission keeps the mention menu shut. */
  lookupReferences?: (query: string, signal: AbortSignal) => Promise<MobileReferencePayload>
  placeholder?: string
  running?: boolean
  sending?: boolean
  sessionId?: string
}

/**
 * Sends text prompts and exposes controls backed by the session APIs.
 *
 * Native pickers commit the existing desktop preset/model APIs. Permission
 * choices come from the history projection; the shared selection hook confirms
 * full access and submits the existing `/permission <preset>` command. Unsupported controls remain visibly
 * disabled instead of changing local state without a desktop acknowledgement.
 *
 * @param props - Prompt callback, session identity, and host projections.
 * @returns The native prompt composer.
 */
export function WorkspaceComposer({
  agentPreset,
  busyEnter = 'queue',
  canContinue = false,
  cancelling = false,
  continuing = false,
  disabled = false,
  offline = false,
  footer,
  header,
  model,
  onCancel,
  onContinue,
  onExitPlan,
  onOpenGoal,
  onSelectMode,
  onSelectModel,
  onSelectPermission,
  onSend,
  modelCatalog,
  modelCatalogError = false,
  modelCatalogLoading = false,
  onRetryModels,
  selectionPending = false,
  commands,
  skills,
  lookupReferences,
  permissionLocked = false,
  permissions,
  plan,
  presets,
  placeholder = message('composer.placeholder'),
  running = false,
  sending = false,
  sessionId,
  variant = 'docked',
  draftScope,
}: Props): React.JSX.Element {
  const theme = useAppTheme()
  const s = useThemedStyles(makeWorkspaceComposerStyles)
  const { width, height, fontScale } = useWindowDimensions()
  const layout = composerLayout(width, fontScale)
  const draftKey = draftScope ?? sessionId ?? 'workspace'
  const text = useComposerDraftStore((state) => state.drafts[draftKey] ?? '')
  const setDraft = useComposerDraftStore((state) => state.setDraft)
  const setText = (value: string): void => setDraft(draftKey, value)
  const [inputHeight, setInputHeight] = useState(0)
  const [focused, setFocused] = useState(false)
  // One surface at a time: every trigger in the control row and dock opens the
  // same menu, so they share one open state instead of three navigation targets.
  const [openPicker, setOpenPicker] = useState<'add' | 'mode' | 'model' | 'permission' | undefined>(undefined)
  // The `/` menu follows the caret, not just the text, so a pick replaces the
  // exact token the user is typing.
  const [caret, setCaret] = useState(0)
  const [commandMenuDismissed, setCommandMenuDismissed] = useState(false)
  const [mentionMenuDismissed, setMentionMenuDismissed] = useState(false)
  const prevDraftTextRef = useRef(text)
  useEffect(() => {
    if (text !== prevDraftTextRef.current) {
      prevDraftTextRef.current = text
      if (!focused) {
        setCaret(text.length)
        setCommandMenuDismissed(false)
        setMentionMenuDismissed(false)
      }
    }
  }, [focused, text])
  const controlsDisabled = disabled || sending || cancelling || continuing || selectionPending
  const { chooseImageSource, draftImages, pasteClipboardImage, setDraftImages } =
    useComposerAttachments(controlsDisabled)
  const [previewImageIndex, setPreviewImageIndex] = useState<number | undefined>(undefined)
  const [workspacePickerOpen, setWorkspacePickerOpen] = useState(false)
  const modelTriggerRef = useRef<View>(null)
  const sendingRef = useRef(false)
  const hasContent = text.trim() !== '' || draftImages.length > 0
  const action = composerPrimaryAction({
    canContinue: canContinue && onContinue !== undefined,
    cancelling,
    continuing,
    disabled,
    hasText: hasContent,
    offline,
    running,
    sending,
  })
  const send = async (): Promise<void> => {
    const value = text.trim()
    if (sendingRef.current || action.kind !== 'send' || action.disabled || !hasContent) return
    sendingRef.current = true
    const sentImages = new Set(draftImages)
    const content: MobilePromptContent = [
      ...(value ? [{ type: 'text' as const, text: value }] : []),
      ...draftImages.map(({ data, mediaType, name }) => ({
        type: 'image' as const,
        data,
        mediaType,
        ...(name ? { name } : {}),
      })),
    ]
    try {
      tapFeedback()
      await onSend(content)
      useComposerDraftStore.getState().clearSentDraft(draftKey, text)
      setDraftImages((current) => current.filter((image) => !sentImages.has(image)))
    } catch {
      showSnackbar(message('composer.sendRetainedNotice'))
    } finally {
      sendingRef.current = false
    }
  }
  const insertPickedWorkspaceMention = (mention: string, isDirectory: boolean): void => {
    const at = Math.max(0, Math.min(caret, text.length))
    const before = text.slice(0, at)
    const after = text.slice(at)
    const lead = before.length > 0 && !/\s$/.test(before) ? ' ' : ''
    const tail = isDirectory ? '' : after.startsWith(' ') ? '' : ' '
    const inserted = `${lead}${mention}${tail}`
    setText(`${before}${inserted}${after}`)
    setCaret(before.length + inserted.length)
  }
  const hasSession = sessionId !== undefined && sessionId.length > 0
  const modeLabel = agentPresetLabel(agentPreset)
  const modelName =
    model === undefined ? message('session.selectModel') : catalogModelLabel(modelCatalog?.groups ?? [], model)
  const selectedModelEntry = selectedCatalogModel(modelCatalog?.groups ?? [], model)
  const effectiveEffort = model?.reasoningEffort ?? selectedModelEntry?.reasoning?.defaultEffort
  const effortLabel =
    effectiveEffort === undefined
      ? undefined
      : reasoningEffortLabel(effectiveEffort, selectedModelEntry?.reasoning?.efforts ?? [])
  const selectedModelLabel = [modelName, effortLabel].filter(Boolean).join(' · ')
  const selectedPermissionLabel =
    permissions === undefined
      ? message('session.permissionWorkspaceBadge')
      : permissionLabel(permissions.currentValue, permissions)
  const submitting = sending || cancelling || continuing || selectionPending

  // The three pickers print the same rows the Web's `Menu` primitive does: the
  // projection's own options, with the current value checked.
  const permissionGroups: NativeMenuGroup[] = [
    {
      options: (permissions?.options ?? [])
        .filter((option) => option.value !== 'custom')
        .map((option) => ({
          description: option.description ?? permissionDescription(option.value),
          disabled: permissionLocked || submitting || option.value === permissions?.currentValue,
          busy: selectionPending && option.value !== permissions?.currentValue,
          icon: 'shield-outline' as const,
          label: permissionLabel(option.value, permissions ?? option.value),
          selected: option.value === permissions?.currentValue,
          value: option.value,
        })),
    },
  ]
  const permissionNotice: NativeMenuNotice | undefined = permissionLocked
    ? { text: message('permission.lockedWhileRunning') }
    : permissions === undefined
      ? { text: message('permission.noProjection') }
      : undefined
  const modeGroups: NativeMenuGroup[] = [
    {
      options: (presets ?? [])
        .filter((preset) => preset.broken === undefined)
        .map((preset) => ({
          description: preset.description?.trim() || undefined,
          disabled: !hasSession || submitting,
          icon: 'agent-preset-outline' as const,
          label: agentPresetName(preset),
          selected: preset.id === (agentPreset ?? 'standard'),
          value: preset.id,
        })),
    },
  ]
  const modeNotice: NativeMenuNotice | undefined = hasSession ? undefined : { text: message('mode.needsSession') }
  const modelNotice: NativeMenuNotice | undefined = hasSession
    ? undefined
    : { text: message('composer.modelNeedsSession') }
  const selectModelOption = (choice: { provider: string; model: string }): void => {
    if (controlsDisabled || !hasSession) return
    const entry = selectedCatalogModel(modelCatalog?.groups ?? [], choice)
    if (entry === undefined) return
    const effort = entry.reasoning?.defaultEffort
    void onSelectModel?.({ ...choice, ...(effort === undefined ? {} : { reasoningEffort: effort }) })
  }

  // `ui-commands`: the add menu groups what the press can insert, then the
  // commands that change how the session runs.
  const insertMentionToken = (): void => {
    const at = Math.max(0, Math.min(caret, text.length))
    setText(`${text.slice(0, at)}@${text.slice(at)}`)
    setCaret(at + 1)
    setMentionMenuDismissed(false)
  }
  const addActions: Record<string, () => void> = {
    file: chooseImageSource,
    pasteImage: () => void pasteClipboardImage(),
    ...(lookupReferences === undefined
      ? {}
      : {
          workspaceFile: () => setWorkspacePickerOpen(true),
          mention: insertMentionToken,
        }),
    ...(onOpenGoal === undefined ? {} : { goal: onOpenGoal }),
    ...(onSelectPermission === undefined || permissions === undefined || !hasSession
      ? {}
      : { permission: () => setOpenPicker('permission') }),
    ...(onSelectMode === undefined ? {} : { mode: () => setOpenPicker('mode') }),
    ...(onSelectModel === undefined || !hasSession ? {} : { model: () => setOpenPicker('model') }),
  }
  const addGroups: NativeMenuGroup[] = [
    {
      options: [
        {
          description: message('composer.menuFileDetail'),
          icon: 'paperclip-outline' as const,
          label: message('composer.menuFile'),
          token: 'file',
          value: 'file',
        },
        {
          description: message('composer.menuPasteImageDetail'),
          icon: 'copy-outline' as const,
          label: message('composer.menuPasteImage'),
          token: 'pasteImage',
          value: 'pasteImage',
        },
        ...(lookupReferences === undefined
          ? []
          : [
              {
                description: message('composer.menuWorkspaceFileDetail'),
                icon: 'folder-open-outline' as const,
                label: message('composer.menuWorkspaceFile'),
                token: 'workspaceFile',
                value: 'workspaceFile',
              },
            ]),
        ...(lookupReferences === undefined
          ? []
          : [
              {
                description: message('composer.menuMentionDetail'),
                icon: 'link-outline' as const,
                label: message('composer.menuMention'),
                token: 'mention',
                value: 'mention',
              },
            ]),
      ],
      title: message('composer.menuAddSection'),
    },
    {
      options: [
        ...(onOpenGoal === undefined
          ? []
          : [
              {
                description: message('composer.menuGoalDetail'),
                icon: 'goal-outline' as const,
                label: message('composer.menuGoal'),
                token: 'goal',
                value: 'goal',
              },
            ]),
        ...(onSelectPermission === undefined || permissions === undefined || !hasSession
          ? []
          : [
              {
                // The row's second line states the current preset: the control row
                // no longer repeats it, so this menu is where it is read.
                description: `${selectedPermissionLabel} · ${message('composer.menuPermissionDetail')}`,
                icon: 'shield-outline' as const,
                label: message('composer.menuPermission'),
                token: 'permission',
                value: 'permission',
              },
            ]),
        ...(onSelectMode === undefined
          ? []
          : [
              {
                description: `${modeLabel} · ${message('composer.menuModeDetail')}`,
                icon: 'sliders-two-outline' as const,
                label: message('composer.menuMode'),
                token: 'mode',
                value: 'mode',
              },
            ]),
        ...(onSelectModel === undefined || !hasSession
          ? []
          : [
              {
                description: message('composer.menuModelDetail'),
                icon: 'data-outline' as const,
                label: message('composer.menuModel'),
                token: 'model',
                value: 'model',
              },
            ]),
      ],
      title: message('composer.menuCommandSection'),
    },
  ].filter((group) => group.options.length > 0)
  // `PermissionSelect.module.css` hides the access label below a 460px composer
  // row, leaving the glyph and chevron; the phone card is narrower than that.

  return (
    <View style={s.wrap}>
      {header === undefined ? null : <View style={s.constrained}>{header}</View>}
      <View style={[s.stack, s.constrained]}>
        <View style={[s.card, focused && s.cardFocused]}>
          {draftImages.length > 0 ? (
            <View
              accessibilityLabel={format('composer.imagesAdded', {
                count: draftImages.length,
                size: formatAttachmentBytes(attachmentBytes(draftImages)),
              })}
              style={s.previewRow}
            >
              {draftImages.map((image, index) => (
                <View key={`${image.uri}-${index}`} style={s.preview}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      tapFeedback()
                      setPreviewImageIndex(index)
                    }}
                    style={({ pressed }) => pressed && s.pressed}
                  >
                    <Image
                      accessibilityLabel={image.name ?? format('composer.attachmentImage', { index: index + 1 })}
                      cachePolicy="memory-disk"
                      contentFit="cover"
                      source={{ uri: image.uri }}
                      style={s.previewImage}
                    />
                  </Pressable>
                  <Pressable
                    android_ripple={{ borderless: false }}
                    accessibilityRole="button"
                    accessibilityLabel={format('composer.removeAttachment', { index: index + 1 })}
                    hitSlop={12}
                    onPress={() => setDraftImages((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                    style={({ pressed }) => [s.removePreview, pressed && s.pressed]}
                  >
                    <NativeIcon name="close-outline" size={12} color={theme.colors.onScrim} />
                  </Pressable>
                </View>
              ))}
              <Text maxFontSizeMultiplier={1.3} style={s.previewSize}>
                {formatAttachmentBytes(attachmentBytes(draftImages))}
              </Text>
            </View>
          ) : null}
          <TextInput
            accessibilityLabel={message('composer.inputLabel')}
            testID="composer-text-input"
            multiline
            value={text}
            onChangeText={(value) => {
              setText(value)
              setCommandMenuDismissed(false)
              setMentionMenuDismissed(false)
            }}
            onSelectionChange={(event) => setCaret(event.nativeEvent.selection.start)}
            placeholder={offline && text === '' ? message('composer.offlinePlaceholder') : placeholder}
            placeholderTextColor={theme.colors.inkFaint}
            onBlur={() => setFocused(false)}
            onFocus={() => setFocused(true)}
            style={[
              s.input,
              {
                // `InputBar .hero .input`: the hero keeps a two-line floor
                // (2 x 24 line + 4pt = 52); the docked card collapses to content.
                minHeight: variant === 'hero' ? Math.max(52, layout.inputMinHeight) : layout.inputMinHeight,
                height: Math.max(
                  variant === 'hero' ? Math.max(52, layout.inputMinHeight) : layout.inputMinHeight,
                  Math.min(inputHeight, height * 0.3, 336),
                ),
              },
            ]}
            onContentSizeChange={(event) => setInputHeight(event.nativeEvent.contentSize.height)}
            selectionColor={theme.colors.accent}
            underlineColorAndroid="transparent"
            textAlignVertical="top"
            editable={!controlsDisabled}
            returnKeyType={composerInputPolicy.returnKeyType}
            submitBehavior={composerInputPolicy.submitBehavior}
          />
          <View style={s.controlRow}>
            <Pressable
              android_ripple={{ borderless: false }}
              accessibilityRole="button"
              accessibilityLabel={message('composer.addContent')}
              accessibilityState={{ disabled: controlsDisabled, expanded: openPicker === 'add' }}
              disabled={controlsDisabled}
              hitSlop={8}
              onPress={() => setOpenPicker('add')}
              style={({ pressed }) => [s.add, controlsDisabled && s.iconDisabled, pressed && s.pressed]}
            >
              <NativeIcon name="plus-outline" weight="medium" size={14} color={theme.colors.ink} />
            </Pressable>
            <View style={s.tools}>
              {hasSession && permissions?.currentValue === 'danger-full-access' && onSelectPermission !== undefined ? (
                <Pressable
                  android_ripple={{ borderless: false }}
                  accessibilityRole="button"
                  accessibilityLabel={selectedPermissionLabel}
                  accessibilityState={{
                    disabled: controlsDisabled || permissionLocked,
                    expanded: openPicker === 'permission',
                  }}
                  disabled={controlsDisabled || permissionLocked}
                  hitSlop={{ top: 8, bottom: 8 }}
                  onPress={() => setOpenPicker('permission')}
                  style={({ pressed }) => [
                    s.permissionWarningChip,
                    (controlsDisabled || permissionLocked) && s.disabledTool,
                    pressed && s.pressed,
                  ]}
                >
                  <NativeIcon name="warning-outline" size={13} color={theme.colors.warningText} />
                  <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={s.permissionWarningText}>
                    {selectedPermissionLabel}
                  </Text>
                </Pressable>
              ) : null}
              {hasSession ? (
                <NativePlanChip
                  locked={controlsDisabled}
                  onExit={async () => {
                    try {
                      if (onExitPlan !== undefined) await onExitPlan()
                      else await onSend([{ type: 'text', text: '/plan off' }])
                      return null
                    } catch (reason) {
                      return reason instanceof Error ? reason.message : String(reason)
                    }
                  }}
                  plan={plan}
                />
              ) : null}
            </View>
            <View style={s.trailing}>
              {selectionPending ? (
                <ActivityIndicator
                  accessibilityLabel={message('composer.switching')}
                  size="small"
                  color={theme.colors.inkMuted}
                />
              ) : null}
              {hasSession ? (
                <Pressable
                  android_ripple={{ borderless: false }}
                  ref={modelTriggerRef}
                  accessibilityRole="button"
                  accessibilityLabel={format('composer.selectModel', { label: selectedModelLabel })}
                  accessibilityState={{ disabled: controlsDisabled, expanded: openPicker === 'model' }}
                  disabled={controlsDisabled}
                  hitSlop={{ top: 8, bottom: 8 }}
                  onPress={() => setOpenPicker('model')}
                  style={({ pressed }) => [
                    s.tool,
                    s.modelControl,
                    controlsDisabled && s.disabledTool,
                    pressed && s.pressed,
                  ]}
                >
                  {layout.iconModel ? <NativeIcon name="data-outline" size={14} color={theme.colors.inkMuted} /> : null}
                  {layout.iconModel ? null : (
                    <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={s.modelText}>
                      {modelName}
                    </Text>
                  )}
                  {layout.iconModel || effortLabel === undefined ? null : (
                    <Text numberOfLines={1} style={s.effortText}>
                      {effortLabel}
                    </Text>
                  )}
                  <NativeIcon
                    name={openPicker === 'model' ? 'chevron-up-outline' : 'chevron-down-outline'}
                    size={14}
                    color={theme.colors.inkFaint}
                  />
                </Pressable>
              ) : (
                <View
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={message('composer.modelNeedsSession')}
                  accessibilityState={{ disabled: true }}
                  style={[s.disabledTool, s.modelControl]}
                >
                  <NativeIcon name="data-outline" size={14} color={theme.colors.inkMuted} />
                  {layout.iconModel ? null : (
                    <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={s.modelText}>
                      {message('composer.modelLocked')}
                    </Text>
                  )}
                </View>
              )}
              {onCancel !== undefined && action.kind === 'stop' ? (
                <Pressable
                  android_ripple={{ borderless: false }}
                  accessibilityRole="button"
                  accessibilityLabel={action.busy ? message('composer.stopping') : message('composer.stop')}
                  accessibilityState={{ busy: action.busy, disabled: action.disabled }}
                  disabled={action.disabled}
                  hitSlop={5}
                  onPress={onCancel}
                  style={[s.send, action.disabled && s.sendDisabled]}
                >
                  {action.busy ? (
                    <ActivityIndicator color={theme.colors.onAccent} />
                  ) : (
                    <NativeIcon name="stop-fill" size={16} color={theme.colors.onAccent} />
                  )}
                </Pressable>
              ) : onContinue !== undefined && action.kind === 'continue' ? (
                <Pressable
                  android_ripple={{ borderless: false }}
                  accessibilityRole="button"
                  accessibilityLabel={
                    offline
                      ? message('composer.offlineSendLabel')
                      : action.busy
                        ? message('composer.continuingGenerating')
                        : message('composer.continueGenerating')
                  }
                  accessibilityState={{ busy: action.busy, disabled: action.disabled }}
                  disabled={action.disabled}
                  hitSlop={5}
                  onPress={onContinue}
                  style={[s.send, action.disabled && s.sendDisabled]}
                >
                  {action.busy ? (
                    <ActivityIndicator color={theme.colors.onAccent} />
                  ) : (
                    <NativeIcon name="play-outline" size={16} color={theme.colors.onAccent} />
                  )}
                </Pressable>
              ) : (
                <Pressable
                  android_ripple={{ borderless: false }}
                  accessibilityRole="button"
                  accessibilityLabel={
                    offline
                      ? message('composer.offlineSendLabel')
                      : action.busy
                        ? message('composer.sending')
                        : running && hasContent
                          ? message(busyEnter === 'steer' ? 'composer.sendSteer' : 'composer.sendQueue')
                          : message('composer.send')
                  }
                  accessibilityState={{ busy: action.busy, disabled: action.disabled }}
                  disabled={action.disabled}
                  hitSlop={5}
                  onPress={() => void send()}
                  style={[s.send, action.disabled && s.sendDisabled]}
                >
                  {action.busy ? (
                    <ActivityIndicator color={theme.colors.onAccent} />
                  ) : (
                    <NativeIcon name="arrow-up" size={16} color={theme.colors.onAccent} />
                  )}
                </Pressable>
              )}
            </View>
          </View>
        </View>
      </View>
      <NativeDraftImagePreviewSheet
        images={draftImages}
        index={previewImageIndex}
        onChangeIndex={setPreviewImageIndex}
        onClose={() => setPreviewImageIndex(undefined)}
        onRemove={(removeIdx) => {
          setDraftImages((current) => {
            const next = current.filter((_, itemIdx) => itemIdx !== removeIdx)
            if (next.length === 0) setPreviewImageIndex(undefined)
            else setPreviewImageIndex(Math.min(removeIdx, next.length - 1))
            return next
          })
        }}
      />
      <WorkspaceComposerMenus
        addActions={addActions}
        addGroups={addGroups}
        agentPreset={agentPreset}
        caret={caret}
        commandMenuDismissed={commandMenuDismissed}
        commands={commands}
        controlsDisabled={controlsDisabled}
        hasSession={hasSession}
        lookupReferences={lookupReferences}
        mentionMenuDismissed={mentionMenuDismissed}
        modeGroups={modeGroups}
        modeNotice={modeNotice}
        model={model}
        modelCatalog={modelCatalog}
        modelCatalogError={modelCatalogError}
        modelCatalogLoading={modelCatalogLoading}
        modelNotice={modelNotice}
        modelTriggerRef={modelTriggerRef}
        onCloseCommandMenu={() => setCommandMenuDismissed(true)}
        onCloseMentionMenu={() => setMentionMenuDismissed(true)}
        onClosePicker={() => setOpenPicker(undefined)}
        onCloseWorkspacePicker={() => setWorkspacePickerOpen(false)}
        onInsertWorkspaceMention={insertPickedWorkspaceMention}
        onRetryModels={onRetryModels}
        onSelectMode={onSelectMode}
        onSelectModel={onSelectModel}
        onSelectModelOption={selectModelOption}
        onSelectPermission={onSelectPermission}
        onTextAndCaretChange={(nextText, nextCaret, dismissed) => {
          setText(nextText)
          setCaret(nextCaret)
          if (dismissed === 'command') setCommandMenuDismissed(true)
          else setMentionMenuDismissed(true)
        }}
        openPicker={openPicker}
        permissionGroups={permissionGroups}
        permissionLocked={permissionLocked}
        permissionNotice={permissionNotice}
        permissions={permissions}
        skills={skills}
        text={text}
        workspacePickerOpen={workspacePickerOpen}
      />
      {footer === undefined ? null : <View style={s.footer}>{footer}</View>}
    </View>
  )
}
