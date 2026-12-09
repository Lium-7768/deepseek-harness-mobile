import { deviceBoundSecureStoreOptions } from '@/api/secure-store-options'
import type { MobileConnection } from '@/types/mobile'
async function loadSecureStore() {
  try {
    return await import('expo-secure-store')
  } catch {
    return undefined
  }
}

const PROFILES_KEY = 'dsh.connection-profiles.v1'

export interface SavedDesktopProfile {
  /** Stable key: `device:<deviceId>`. */
  id: string
  label: string
  connection: MobileConnection
  lastUsedAt: number
}

export function profileIdOf(connection: MobileConnection): string {
  return `device:${connection.deviceId}`
}

export function profileLabelOf(connection: MobileConnection): string {
  try {
    return new URL(connection.gatewayUrl).host
  } catch {
    return connection.gatewayUrl
  }
}

function isEphemeralTunnelHost(urlText: string): boolean {
  try {
    const host = new URL(urlText).hostname.toLowerCase()
    return (
      host.endsWith('.trycloudflare.com') ||
      host.endsWith('.ngrok-free.app') ||
      host.endsWith('.ngrok.app') ||
      host.endsWith('.ngrok.io') ||
      host.endsWith('.loca.lt')
    )
  } catch {
    return false
  }
}

/** Upserts a paired connection into the profile list, auto-rebinding rotated tunnel URLs. */
export function upsertProfileList(
  existing: readonly SavedDesktopProfile[],
  connection: MobileConnection,
  options: { replaceActiveTunnelId?: string; now?: number } = {},
): SavedDesktopProfile[] {
  const now = options.now ?? Date.now()
  const id = profileIdOf(connection)
  const label = profileLabelOf(connection)
  const entry: SavedDesktopProfile = { id, label, connection, lastUsedAt: now }
  const newIsTunnel = isEphemeralTunnelHost(connection.gatewayUrl)
  const rest = existing.filter((p) => {
    if (p.id === id || p.connection.gatewayUrl === connection.gatewayUrl) return false
    if (
      newIsTunnel &&
      options.replaceActiveTunnelId !== undefined &&
      p.id === options.replaceActiveTunnelId &&
      isEphemeralTunnelHost(p.connection.gatewayUrl)
    ) {
      return false
    }
    return true
  })
  return [entry, ...rest].slice(0, 10)
}

export async function loadConnectionProfiles(): Promise<SavedDesktopProfile[]> {
  try {
    const store = await loadSecureStore()
    if (!store) return []
    const raw = await store.getItemAsync(PROFILES_KEY, deviceBoundSecureStoreOptions(store))
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is SavedDesktopProfile =>
        item !== null &&
        typeof item === 'object' &&
        typeof (item as SavedDesktopProfile).id === 'string' &&
        typeof (item as SavedDesktopProfile).label === 'string' &&
        typeof (item as SavedDesktopProfile).connection?.gatewayUrl === 'string' &&
        typeof (item as SavedDesktopProfile).connection?.deviceId === 'string' &&
        typeof (item as SavedDesktopProfile).connection?.accessToken === 'string',
    )
  } catch {
    return []
  }
}

export async function saveConnectionProfiles(profiles: readonly SavedDesktopProfile[]): Promise<void> {
  try {
    const store = await loadSecureStore()
    if (!store) return
    if (profiles.length === 0) {
      await store.deleteItemAsync(PROFILES_KEY, deviceBoundSecureStoreOptions(store))
    } else {
      await store.setItemAsync(PROFILES_KEY, JSON.stringify(profiles), deviceBoundSecureStoreOptions(store))
    }
  } catch {
    // Best-effort profile persistence.
  }
}
