import { t as message } from '@/locale'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { create } from 'zustand'

export const QUICK_PROMPTS_STORAGE_KEY = 'dsh.mobile.quickPrompts.v1'

export interface QuickPromptItem {
  readonly id: string
  readonly label: string
  readonly body: string
  readonly builtin?: boolean
}

export function builtinQuickPrompts(): QuickPromptItem[] {
  return [
    {
      id: 'builtin:continue',
      label: message('composer.quickPromptContinue'),
      body: message('composer.quickPromptContinueText'),
      builtin: true,
    },
    {
      id: 'builtin:tests',
      label: message('composer.quickPromptRunTests'),
      body: message('composer.quickPromptRunTestsText'),
      builtin: true,
    },
    {
      id: 'builtin:diff',
      label: message('composer.quickPromptCheckDiff'),
      body: message('composer.quickPromptCheckDiffText'),
      builtin: true,
    },
    {
      id: 'builtin:summary',
      label: message('composer.quickPromptSummarize'),
      body: message('composer.quickPromptSummarizeText'),
      builtin: true,
    },
    {
      id: 'builtin:plan',
      label: message('composer.quickPromptPlanOnly'),
      body: message('composer.quickPromptPlanOnlyText'),
      builtin: true,
    },
  ]
}

/** Wraps arbitrary clipboard text in a clean Markdown code fence, widening the fence if backticks appear inside. */
export function wrapTextAsCodeBlock(raw: string): string {
  const trimmed = raw.replace(/^\n+|\n+$/g, '')
  if (trimmed.trim() === '') return ''
  const runs = trimmed.match(/`{3,}/g) ?? []
  const maxTicks = runs.reduce((acc, item) => Math.max(acc, item.length), 2)
  const fence = '`'.repeat(Math.max(3, maxTicks + 1))
  return `${fence}\n${trimmed}\n${fence}\n`
}

type QuickPromptsState = {
  customItems: QuickPromptItem[]
  hydrated: boolean
  hydrate: () => Promise<void>
  addPrompt: (label: string, body: string) => Promise<void>
  removePrompt: (id: string) => Promise<void>
}

export const useQuickPromptsStore = create<QuickPromptsState>((set, get) => ({
  customItems: [],
  hydrated: false,
  hydrate: async () => {
    if (get().hydrated) return
    try {
      const raw = await AsyncStorage.getItem(QUICK_PROMPTS_STORAGE_KEY)
      if (!raw) {
        set({ hydrated: true })
        return
      }
      const parsed: unknown = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        const valid = parsed.filter(
          (item): item is QuickPromptItem =>
            typeof item === 'object' &&
            item !== null &&
            typeof (item as Record<string, unknown>).id === 'string' &&
            typeof (item as Record<string, unknown>).label === 'string' &&
            typeof (item as Record<string, unknown>).body === 'string',
        )
        set({ customItems: valid, hydrated: true })
        return
      }
    } catch {
      // Fall back to empty custom list when storage cannot be parsed.
    }
    set({ hydrated: true })
  },
  addPrompt: async (label: string, body: string) => {
    const cleanLabel = label.trim()
    const cleanBody = body.trim()
    if (cleanLabel === '' || cleanBody === '') return
    const nextItem: QuickPromptItem = { id: `custom:${Date.now()}`, label: cleanLabel, body: cleanBody }
    const next = [nextItem, ...get().customItems]
    set({ customItems: next, hydrated: true })
    try {
      await AsyncStorage.setItem(QUICK_PROMPTS_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // Keep in-memory custom prompts even if persistence fails.
    }
  },
  removePrompt: async (id: string) => {
    const next = get().customItems.filter((item) => item.id !== id)
    set({ customItems: next })
    try {
      await AsyncStorage.setItem(QUICK_PROMPTS_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // Keep in-memory state when persistence is unavailable.
    }
  },
}))
