import type { MobileConnection } from '@/types/mobile'

export function mobileConnectionScope(connection: MobileConnection | undefined): string | undefined {
  return connection === undefined
    ? undefined
    : `${encodeURIComponent(connection.gatewayUrl)}:${encodeURIComponent(connection.deviceId)}`
}
