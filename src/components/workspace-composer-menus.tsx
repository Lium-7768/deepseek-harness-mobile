import { applyCommandPick, type CommandTrigger } from '@/components/input-trigger-logic'
import { pickMention } from '@/components/mention-logic'
import { NativeInputTriggerMenu } from '@/components/native-input-trigger-menu'
import { NativeMentionMenu } from '@/components/native-mention-menu'
import { NativeMenuPanel, type NativeMenuGroup, type NativeMenuNotice } from '@/components/native-menu-panel'
import { NativeModelPicker } from '@/components/native-model-picker'
import { NativeWorkspaceFilePicker } from '@/components/native-workspace-file-picker'
import { t as message } from '@/locale'
import type {
  MobileCommandDescriptor,
  MobileModelSelection,
  MobilePermissionSelect,
  MobileReferencePayload,
  MobileSessionModelsPayload,
  MobileSkillDescriptor,
} from '@/types/mobile'
import type { RefObject } from 'react'
import type { View } from 'react-native'

export type ComposerOpenPicker = 'add' | 'permission' | 'mode' | 'model' | undefined

export function WorkspaceComposerMenus({
  addActions,
  addGroups,
  agentPreset,
  caret,
  commandMenuDismissed,
  commands,
  controlsDisabled,
  hasSession,
  lookupReferences,
  mentionMenuDismissed,
  modeGroups,
  modeNotice,
  model,
  modelCatalog,
  modelCatalogError,
  modelCatalogLoading,
  modelNotice,
  modelTriggerRef,
  onCloseCommandMenu,
  onCloseMentionMenu,
  onClosePicker,
  onCloseWorkspacePicker,
  onInsertWorkspaceMention,
  onRetryModels,
  onSelectMode,
  onSelectModel,
  onSelectModelOption,
  onSelectPermission,
  onTextAndCaretChange,
  openPicker,
  permissionGroups,
  permissionLocked,
  permissionNotice,
  permissions,
  skills,
  text,
  workspacePickerOpen,
}: {
  readonly addActions: Record<string, () => void>
  readonly addGroups: NativeMenuGroup[]
  readonly agentPreset: string | undefined
  readonly caret: number
  readonly commandMenuDismissed: boolean
  readonly commands: MobileCommandDescriptor[] | undefined
  readonly controlsDisabled: boolean
  readonly hasSession: boolean
  readonly lookupReferences: ((query: string, signal: AbortSignal) => Promise<MobileReferencePayload>) | undefined
  readonly mentionMenuDismissed: boolean
  readonly modeGroups: NativeMenuGroup[]
  readonly modeNotice: NativeMenuNotice | undefined
  readonly model: MobileModelSelection | undefined
  readonly modelCatalog: MobileSessionModelsPayload | undefined
  readonly modelCatalogError: boolean | undefined
  readonly modelCatalogLoading: boolean | undefined
  readonly modelNotice: NativeMenuNotice | undefined
  readonly modelTriggerRef: RefObject<View | null>
  readonly onCloseCommandMenu: () => void
  readonly onCloseMentionMenu: () => void
  readonly onClosePicker: () => void
  readonly onCloseWorkspacePicker: () => void
  readonly onInsertWorkspaceMention: (mention: string, isDirectory: boolean) => void
  readonly onRetryModels: (() => Promise<unknown>) | undefined
  readonly onSelectMode: ((presetId: string) => void | Promise<void>) | undefined
  readonly onSelectModel: ((selection: MobileModelSelection) => void | Promise<void>) | undefined
  readonly onSelectModelOption: (choice: { provider: string; model: string }) => void
  readonly onSelectPermission: ((value: string) => void | Promise<void>) | undefined
  readonly onTextAndCaretChange: (nextText: string, nextCaret: number, dismissed: 'command' | 'mention') => void
  readonly openPicker: ComposerOpenPicker
  readonly permissionGroups: NativeMenuGroup[]
  readonly permissionLocked: boolean
  readonly permissionNotice: NativeMenuNotice | undefined
  readonly permissions: MobilePermissionSelect | undefined
  readonly skills: MobileSkillDescriptor[] | undefined
  readonly text: string
  readonly workspacePickerOpen: boolean
}): React.JSX.Element {
  return (
    <>
      <NativeMenuPanel
        actionMenu
        groups={addGroups}
        onClose={onClosePicker}
        onSelect={(value) => {
          addActions[value]?.()
        }}
        open={openPicker === 'add'}
        title={message('composer.addContent')}
      />
      <NativeMenuPanel
        groups={permissionGroups}
        notice={permissionNotice}
        onClose={onClosePicker}
        onSelect={(value) => {
          if (!controlsDisabled && !permissionLocked && hasSession && value !== permissions?.currentValue)
            void onSelectPermission?.(value)
        }}
        open={openPicker === 'permission'}
        rowRole="select"
        title={message('permission.selectTitle')}
      />
      <NativeMenuPanel
        groups={modeGroups}
        notice={modeNotice}
        onClose={onClosePicker}
        onSelect={(value) => {
          if (!controlsDisabled && hasSession && value !== (agentPreset ?? 'standard')) void onSelectMode?.(value)
        }}
        open={openPicker === 'mode'}
        rowRole="select"
        title={message('mode.selectTitle')}
      />
      {commands === undefined || commandMenuDismissed ? null : (
        <NativeInputTriggerMenu
          caret={caret}
          commands={commands}
          skills={skills}
          onClose={onCloseCommandMenu}
          onPick={(picked, trigger: CommandTrigger) => {
            const next = applyCommandPick(text, trigger, picked.name)
            onTextAndCaretChange(next.text, next.caret, 'command')
          }}
          text={text}
        />
      )}
      {lookupReferences === undefined || mentionMenuDismissed ? null : (
        <NativeMentionMenu
          caret={caret}
          lookup={lookupReferences}
          onClose={onCloseMentionMenu}
          onPick={(row, trigger) => {
            const next = pickMention(text, trigger, row)
            onTextAndCaretChange(next.text, next.caret, 'mention')
          }}
          text={text}
        />
      )}
      <NativeModelPicker
        anchorRef={modelTriggerRef}
        disabled={controlsDisabled || !hasSession || onSelectModel === undefined}
        effort={model?.reasoningEffort}
        groups={modelCatalog?.groups ?? []}
        failures={modelCatalog?.failures ?? []}
        routable={modelCatalog?.routable}
        loading={modelCatalogLoading}
        failed={modelCatalogError}
        onRetry={onRetryModels}
        notice={modelNotice?.text}
        onClose={onClosePicker}
        onSelectEffort={(level) => {
          if (model !== undefined && !controlsDisabled && level !== model.reasoningEffort)
            void onSelectModel?.({ ...model, reasoningEffort: level })
        }}
        onSelectModel={onSelectModelOption}
        open={openPicker === 'model'}
        selection={model === undefined ? undefined : { model: model.model, provider: model.provider }}
      />
      {lookupReferences !== undefined && workspacePickerOpen ? (
        <NativeWorkspaceFilePicker
          lookup={lookupReferences}
          onClose={onCloseWorkspacePicker}
          onPick={onInsertWorkspaceMention}
          open={workspacePickerOpen}
        />
      ) : null}
    </>
  )
}
