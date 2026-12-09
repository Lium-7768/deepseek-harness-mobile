import type { SessionListStorage } from '@/state/session-list-cache'
import type { MobilePromptContent } from '@/types/mobile'
import { create } from 'zustand'

const OUTBOX_KEY = 'dsh.offline-outbox.v1'

export interface QueuedOutboundPrompt {
  id: string
  sessionId: string
  content: MobilePromptContent
  createdAt: number
}

interface OfflineOutboxState {
  hydrated: boolean
  flushing: boolean
  items: QueuedOutboundPrompt[]
  hydrate: (storageOverride?: SessionListStorage) => Promise<void>
  enqueue: (
    sessionId: string,
    content: MobilePromptContent,
    storageOverride?: SessionListStorage,
  ) => Promise<QueuedOutboundPrompt>
  remove: (id: string, storageOverride?: SessionListStorage) => Promise<void>
  flushSession: (
    sessionId: string,
    sender: (content: MobilePromptContent) => Promise<unknown>,
    storageOverride?: SessionListStorage,
  ) => Promise<number>
}

async function defaultStorage(): Promise<SessionListStorage | undefined> {
  try {
    const loaded = await import('@react-native-async-storage/async-storage')
    return loaded.default as SessionListStorage
  } catch {
    return undefined
  }
}

async function persistItems(items: QueuedOutboundPrompt[], storageOverride?: SessionListStorage): Promise<void> {
  const store = storageOverride ?? (await defaultStorage())
  if (!store) return
  if (items.length === 0) {
    await store.removeItem(OUTBOX_KEY).catch(() => undefined)
  } else {
    await store.setItem(OUTBOX_KEY, JSON.stringify(items)).catch(() => undefined)
  }
}

export const useOfflineOutboxStore = create<OfflineOutboxState>((set, get) => ({
  hydrated: false,
  flushing: false,
  items: [],
  hydrate: async (storageOverride) => {
    const store = storageOverride ?? (await defaultStorage())
    if (!store) {
      set({ hydrated: true })
      return
    }
    const raw = await store.getItem(OUTBOX_KEY).catch(() => null)
    if (!raw) {
      set({ hydrated: true, items: [] })
      return
    }
    try {
      const parsed = JSON.parse(raw) as unknown
      const items = Array.isArray(parsed)
        ? parsed.filter(
            (x): x is QueuedOutboundPrompt =>
              x !== null &&
              typeof x === 'object' &&
              typeof (x as QueuedOutboundPrompt).id === 'string' &&
              typeof (x as QueuedOutboundPrompt).sessionId === 'string' &&
              (x as QueuedOutboundPrompt).content !== undefined,
          )
        : []
      set({ hydrated: true, items })
    } catch {
      set({ hydrated: true, items: [] })
    }
  },
  enqueue: async (sessionId, content, storageOverride) => {
    const entry: QueuedOutboundPrompt = {
      id: `out_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      sessionId,
      content,
      createdAt: Date.now(),
    }
    const next = [...get().items, entry]
    set({ items: next })
    await persistItems(next, storageOverride)
    return entry
  },
  remove: async (id, storageOverride) => {
    const next = get().items.filter((x) => x.id !== id)
    set({ items: next })
    await persistItems(next, storageOverride)
  },
  flushSession: async (sessionId, sender, storageOverride) => {
    if (get().flushing) return 0
    const matching = get().items.filter((x) => x.sessionId === sessionId)
    if (matching.length === 0) return 0
    set({ flushing: true })
    let sentCount = 0
    try {
      for (const item of matching) {
        await sender(item.content)
        sentCount += 1
        const remaining = get().items.filter((x) => x.id !== item.id)
        set({ items: remaining })
        await persistItems(remaining, storageOverride)
      }
    } finally {
      set({ flushing: false })
    }
    return sentCount
  },
}))
