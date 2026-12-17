/** Copy helpers the settings sections share. */

import { t as message } from '@/locale'

/**
 * Names a settings namespace for its card title.
 * @param ns - Settings namespace id.
 * @returns Localized label, or the raw id when the deployment names no label.
 */
export function pluginLabel(ns: string): string {
  const labels: Record<string, string> = {
    'llm-deepseek': message('settings.groupDeepseekModels'),
    'llm-pi-ai': message('settings.groupPiAiModels'),
    'web-search-deepseek': message('settings.groupDeepseekSearch'),
    'web-deepseek-api': message('settings.webSearchTitle'),
    web: message('settings.webSearchTitle'),
    shell: message('settings.groupTerminal'),
    'bash-sandbox': message('settings.shellTitle'),
    'pwsh-sandbox': message('settings.shellTitle'),
    'agent-loop': message('settings.groupAgentLoop'),
    subagent: message('settings.subagentTitle'),
    'subagent-model-selection-settings': message('settings.subagentTitle'),
    'session-log-deepseek': message('settings.sessionLogTitle'),
  }
  return labels[ns] ?? ns
}

export type ConfigurablePluginGroup = 'agent-loop' | 'shell' | 'subagent' | 'web'

/** Maps a served settings namespace to its configurable desktop plugin editor group, if any. */
export function configurablePluginGroup(ns: string): ConfigurablePluginGroup | undefined {
  if (ns === 'agent-loop') return 'agent-loop'
  if (ns === 'bash-sandbox' || ns === 'pwsh-sandbox') return 'shell'
  if (ns === 'subagent' || ns === 'subagent-model-selection-settings') return 'subagent'
  if (ns === 'web' || ns === 'web-deepseek-api' || ns === 'web-search-deepseek') return 'web'
  return undefined
}

/**
 * Reads the desktop guide's opening paragraph for a shipped preset.
 * @param preset - Preset whose guide is requested.
 * @returns The guide intro, or undefined when the deployment ships no guide text.
 */
export function presetGuideIntro(preset: { id: string }): string | undefined {
  const keys: Record<string, Parameters<typeof message>[0]> = {
    standard: 'settings.presetGuideStandard',
    chat: 'settings.presetGuideChat',
    ptc: 'settings.presetGuidePtc',
    minimal: 'settings.presetGuideMinimal',
    cordis: 'settings.presetGuideCordis',
  }
  const key = keys[preset.id]
  return key === undefined ? undefined : message(key)
}
