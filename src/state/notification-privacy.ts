import { create } from 'zustand'

/**
 * Whether notifications may show what a conversation is about.
 *
 * A banner shows on the lock screen, so a question the agent asked, a tool it wants
 * to run, or an error can be read by anyone holding the phone. With details hidden
 * the banner names only the app and the state ("needs your answer"), never the
 * session title or the text.
 *
 * Kept on the phone only: it is a property of this device, not of the desktop.
 */

const PRIVACY_KEY = 'dsh-mobile-notification-privacy-v1'

let initializing: Promise<void> | undefined

interface NotificationPrivacyState {
  hideDetails: boolean
  initialized: boolean
  initialize(): Promise<void>
  setHideDetails(hide: boolean): Promise<void>
}

type Storage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> }

/**
 * Loads AsyncStorage lazily, so the notice module stays importable where the
 * native storage module is absent (tests); a failure reads as "show details".
 */
async function storage(): Promise<Storage | undefined> {
  try {
    const loaded = await import('@react-native-async-storage/async-storage')
    return loaded.default as Storage
  } catch {
    return undefined
  }
}

export const useNotificationPrivacyStore = create<NotificationPrivacyState>((set, get) => ({
  hideDetails: false,
  initialized: false,
  async initialize(): Promise<void> {
    if (get().initialized) return
    if (initializing !== undefined) return initializing
    initializing = storage()
      .then((store) => store?.getItem(PRIVACY_KEY) ?? null)
      .catch(() => null)
      .then((stored) => {
        if (get().initialized) return
        set({ initialized: true, hideDetails: stored === 'hide' })
      })
      .finally(() => {
        initializing = undefined
      })
    return initializing
  },
  async setHideDetails(hide: boolean): Promise<void> {
    set({ initialized: true, hideDetails: hide })
    const store = await storage()
    await store?.setItem(PRIVACY_KEY, hide ? 'hide' : 'show').catch(() => undefined)
  },
}))

/**
 * Reads the preference, loading it once on first use.
 *
 * @returns True when notifications must not show titles or text.
 */
export async function notificationDetailsHidden(): Promise<boolean> {
  await useNotificationPrivacyStore.getState().initialize()
  return useNotificationPrivacyStore.getState().hideDetails
}
