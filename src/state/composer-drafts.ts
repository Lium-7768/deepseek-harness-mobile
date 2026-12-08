import { mobileConnectionScope } from '@/state/connection-scope'
import type { MobileConnection } from '@/types/mobile'
import { create } from 'zustand'

const DRAFT_STORAGE_PREFIX = 'dsh.composer-drafts.v1:'
const MAX_DRAFTS = 30
const MAX_PERSISTED_CHARS_PER_DRAFT = 16_000

export interface ComposerDraftStorage {
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  removeItem(key: string): Promise<void>
}

interface DraftState {
  drafts: Record<string, string>
  setDraft(key: string, text: string): void
  clearSentDraft(key: string, submitted: string): void
  mergeHydratedDrafts(loaded: Record<string, string>): void
  clear(): void
}

async function defaultDraftStorage(): Promise<ComposerDraftStorage | undefined> {
  try {
    const loaded = await import('@react-native-async-storage/async-storage')
    return loaded.default as ComposerDraftStorage
  } catch {
    return undefined
  }
}

export function composerDraftStorageKey(connection: MobileConnection | undefined): string | undefined {
  const scope = mobileConnectionScope(connection)
  return scope === undefined ? undefined : `${DRAFT_STORAGE_PREFIX}${scope}`
}

export const useComposerDraftStore = create<DraftState>((set) => ({
  drafts: {},
  setDraft(key, text) {
    set((state) => {
      const drafts = { ...state.drafts }
      delete drafts[key]
      if (text) drafts[key] = text
      const keys = Object.keys(drafts)
      for (const expired of keys.slice(0, Math.max(0, keys.length - MAX_DRAFTS))) delete drafts[expired]
      return { drafts }
    })
  },
  clearSentDraft(key, submitted) {
    set((state) => {
      if (state.drafts[key] !== submitted) return state
      const drafts = { ...state.drafts }
      delete drafts[key]
      return { drafts }
    })
  },
  mergeHydratedDrafts(loaded) {
    set((state) => {
      const merged: Record<string, string> = { ...loaded, ...state.drafts }
      const keys = Object.keys(merged)
      for (const expired of keys.slice(0, Math.max(0, keys.length - MAX_DRAFTS))) delete merged[expired]
      return { drafts: merged }
    })
  },
  clear() {
    set({ drafts: {} })
  },
}))

export async function hydratePersistedDrafts(
  connection: MobileConnection | undefined,
  storageOverride?: ComposerDraftStorage,
): Promise<boolean> {
  const storageKey = composerDraftStorageKey(connection)
  if (storageKey === undefined) return false
  const store = storageOverride ?? (await defaultDraftStorage())
  if (store === undefined) return false
  const encoded = await store.getItem(storageKey).catch(() => null)
  if (encoded === null || encoded === '') return false
  try {
    const parsed: unknown = JSON.parse(encoded)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return false
    const clean: Record<string, string> = {}
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string' && v.length > 0) clean[k] = v.slice(0, MAX_PERSISTED_CHARS_PER_DRAFT)
    }
    if (Object.keys(clean).length === 0) return false
    useComposerDraftStore.getState().mergeHydratedDrafts(clean)
    return true
  } catch {
    return false
  }
}

export async function persistComposerDrafts(
  connection: MobileConnection | undefined,
  drafts: Record<string, string>,
  storageOverride?: ComposerDraftStorage,
): Promise<void> {
  const storageKey = composerDraftStorageKey(connection)
  if (storageKey === undefined) return
  const store = storageOverride ?? (await defaultDraftStorage())
  if (store === undefined) return
  const keys = Object.keys(drafts)
  if (keys.length === 0) {
    await store.removeItem(storageKey).catch(() => undefined)
    return
  }
  const bounded: Record<string, string> = {}
  for (const key of keys.slice(-MAX_DRAFTS)) {
    const value = drafts[key]
    if (value) bounded[key] = value.slice(0, MAX_PERSISTED_CHARS_PER_DRAFT)
  }
  await store.setItem(storageKey, JSON.stringify(bounded)).catch(() => undefined)
}

export async function clearPersistedDrafts(
  connection: MobileConnection | undefined,
  storageOverride?: ComposerDraftStorage,
): Promise<void> {
  const storageKey = composerDraftStorageKey(connection)
  if (storageKey === undefined) return
  const store = storageOverride ?? (await defaultDraftStorage())
  await store?.removeItem(storageKey).catch(() => undefined)
}
