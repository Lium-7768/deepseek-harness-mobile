import AsyncStorage from '@react-native-async-storage/async-storage'
import { create } from 'zustand'

export const KEEP_AWAKE_STORAGE_KEY = 'dsh-mobile.keep-awake-while-running.v1'

interface KeepAwakePreferenceState {
  readonly hydrated: boolean
  readonly keepAwakeWhileRunning: boolean
  hydrate: () => Promise<void>
  setKeepAwakeWhileRunning: (enabled: boolean) => Promise<void>
}

let hydrationPromise: Promise<void> | undefined

export const useKeepAwakePreferenceStore = create<KeepAwakePreferenceState>((set) => ({
  hydrated: false,
  keepAwakeWhileRunning: true,
  hydrate: async () => {
    if (hydrationPromise !== undefined) return hydrationPromise
    hydrationPromise = (async () => {
      try {
        const raw = await AsyncStorage.getItem(KEEP_AWAKE_STORAGE_KEY)
        set({ hydrated: true, keepAwakeWhileRunning: raw === null ? true : raw !== '0' })
      } catch {
        set({ hydrated: true })
      }
    })()
    return hydrationPromise
  },
  setKeepAwakeWhileRunning: async (enabled: boolean) => {
    set({ hydrated: true, keepAwakeWhileRunning: enabled })
    try {
      await AsyncStorage.setItem(KEEP_AWAKE_STORAGE_KEY, enabled ? '1' : '0')
    } catch {
      // Best-effort local preference persistence.
    }
  },
}))
