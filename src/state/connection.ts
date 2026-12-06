import { clearConnection, loadConnection, saveConnection } from '@/api/connection-store'
import { MobileApi, MobileApiError } from '@/api/mobile-api'
import { t as message } from '@/locale'
import type { MobileConnection } from '@/types/mobile'
import { create } from 'zustand'

let initialization: Promise<void> | undefined

interface ConnectionState {
  connection?: MobileConnection
  initialized: boolean
  initializationError?: string
  initialize(): Promise<void>
  continueWithoutConnection(): void
  setConnection(connection: MobileConnection): Promise<void>
  /**
   * Deletes the stored credential. With `revokeRemote`, the desktop is first asked
   * to revoke it too, so the token does not stay valid there.
   */
  forgetConnection(options?: { revokeRemote?: boolean }): Promise<void>
}

/** Holds only device-scoped connection metadata for the native mobile client. */
export const useConnectionStore = create<ConnectionState>((set, get) => ({
  initialized: false,
  async initialize(): Promise<void> {
    if (get().initialized && !get().initializationError) return
    if (initialization !== undefined) return initialization
    set({ initialized: false, initializationError: undefined })
    initialization = loadConnection()
      .then(async (connection) => {
        if (connection === undefined) {
          set({ connection: undefined, initialized: true })
          return
        }
        try {
          new MobileApi(connection)
          set({ connection, initialized: true })
        } catch (error) {
          if (!(error instanceof MobileApiError)) throw error
          try {
            await clearConnection()
            set({
              connection: undefined,
              initialized: true,
              initializationError: message('errors.savedGatewayInsecure'),
            })
          } catch (clearError: unknown) {
            // The client still refuses the URL even if secure storage cannot erase it.
            void clearError
            set({
              connection: undefined,
              initialized: true,
              initializationError: message('errors.insecureCredentialClearFailed'),
            })
          }
        }
      })
      .catch(() => {
        // Storage failures are recoverable here; the launch gate owns the visible retry.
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
    await saveConnection(connection)
    set({ connection, initialized: true, initializationError: undefined })
  },
  async forgetConnection(options: { revokeRemote?: boolean } = {}): Promise<void> {
    const connection = get().connection
    if (options.revokeRemote === true && connection !== undefined) {
      // Best effort: an offline or older desktop must not stop the phone from forgetting it.
      await new MobileApi(connection, { timeoutMs: 5_000 }).revokeThisDevice().catch(() => undefined)
    }
    try {
      await clearConnection()
    } finally {
      set({ connection: undefined })
    }
  },
}))
