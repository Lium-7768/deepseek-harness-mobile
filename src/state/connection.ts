import { clearConnection, loadConnection, saveConnection } from '@/api/connection-store'
import { MobileApi, MobileApiError } from '@/api/mobile-api'
import { t as message } from '@/locale'
import {
  loadConnectionProfiles,
  profileIdOf,
  saveConnectionProfiles,
  upsertProfileList,
  type SavedDesktopProfile,
} from '@/state/connection-profiles'
import type { MobileConnection } from '@/types/mobile'
import { create } from 'zustand'

let initialization: Promise<void> | undefined

interface ConnectionState {
  connection?: MobileConnection
  profiles: SavedDesktopProfile[]
  initialized: boolean
  initializationError?: string
  initialize(): Promise<void>
  continueWithoutConnection(): void
  setConnection(connection: MobileConnection): Promise<void>
  switchProfile(profileId: string): Promise<void>
  removeProfile(profileId: string, options?: { revokeRemote?: boolean }): Promise<void>
  /**
   * Deletes the stored credential. With `revokeRemote`, the desktop is first asked
   * to revoke it too, so the token does not stay valid there.
   */
  forgetConnection(options?: { revokeRemote?: boolean }): Promise<void>
}

/** Holds device-scoped connection metadata and saved multi-host desktop profiles. */
export const useConnectionStore = create<ConnectionState>((set, get) => ({
  initialized: false,
  profiles: [],
  async initialize(): Promise<void> {
    if (get().initialized && !get().initializationError) return
    if (initialization !== undefined) return initialization
    set({ initialized: false, initializationError: undefined })
    initialization = Promise.all([
      loadConnection(),
      loadConnectionProfiles().catch(() => [] as SavedDesktopProfile[]),
    ])
      .then(async ([connection, storedProfiles]) => {
        if (connection === undefined) {
          set({ connection: undefined, initialized: true, profiles: storedProfiles })
          return
        }
        try {
          new MobileApi(connection)
          const profiles = upsertProfileList(storedProfiles, connection)
          if (profiles.length !== storedProfiles.length) void saveConnectionProfiles(profiles)
          set({ connection, initialized: true, profiles })
        } catch (error) {
          if (!(error instanceof MobileApiError)) throw error
          try {
            await clearConnection()
            set({
              connection: undefined,
              initialized: true,
              profiles: storedProfiles,
              initializationError: message('errors.savedGatewayInsecure'),
            })
          } catch (clearError: unknown) {
            void clearError
            set({
              connection: undefined,
              initialized: true,
              profiles: storedProfiles,
              initializationError: message('errors.insecureCredentialClearFailed'),
            })
          }
        }
      })
      .catch(() => {
        set({ initialized: true, initializationError: message('errors.credentialStorage') })
      })
      .finally(() => {
        initialization = undefined
      })
    return initialization
  },
  continueWithoutConnection(): void {
    set({ connection: undefined, initialized: true, initializationError: undefined })
  },
  async setConnection(connection: MobileConnection): Promise<void> {
    const previous = get().connection
    const replaceActiveTunnelId = previous !== undefined ? profileIdOf(previous) : undefined
    await saveConnection(connection)
    const nextProfiles = upsertProfileList(
      get().profiles,
      connection,
      replaceActiveTunnelId === undefined ? {} : { replaceActiveTunnelId },
    )
    await saveConnectionProfiles(nextProfiles)
    set({ connection, initialized: true, initializationError: undefined, profiles: nextProfiles })
  },
  async switchProfile(profileId: string): Promise<void> {
    const target = get().profiles.find((p) => p.id === profileId)
    if (!target) return
    await saveConnection(target.connection)
    const nextProfiles = upsertProfileList(get().profiles, target.connection)
    await saveConnectionProfiles(nextProfiles)
    set({ connection: target.connection, initialized: true, initializationError: undefined, profiles: nextProfiles })
  },
  async removeProfile(profileId: string, options: { revokeRemote?: boolean } = {}): Promise<void> {
    const target = get().profiles.find((p) => p.id === profileId)
    if (options.revokeRemote === true && target !== undefined) {
      await new MobileApi(target.connection, { timeoutMs: 5_000 }).revokeThisDevice().catch(() => undefined)
    }
    const current = get().connection
    const nextProfiles = get().profiles.filter((p) => p.id !== profileId)
    await saveConnectionProfiles(nextProfiles)
    if (current !== undefined && profileIdOf(current) === profileId) {
      const fallback = nextProfiles[0]?.connection
      if (fallback) {
        await saveConnection(fallback)
        set({ connection: fallback, profiles: nextProfiles })
      } else {
        await clearConnection()
        set({ connection: undefined, profiles: [] })
      }
    } else {
      set({ profiles: nextProfiles })
    }
  },
  async forgetConnection(options: { revokeRemote?: boolean } = {}): Promise<void> {
    const connection = get().connection
    if (options.revokeRemote === true && connection !== undefined) {
      await new MobileApi(connection, { timeoutMs: 5_000 }).revokeThisDevice().catch(() => undefined)
    }
    const nextProfiles =
      connection === undefined ? get().profiles : get().profiles.filter((p) => p.id !== profileIdOf(connection))
    await saveConnectionProfiles(nextProfiles)
    try {
      await clearConnection()
    } finally {
      set({ connection: undefined, profiles: nextProfiles })
    }
  },
}))
