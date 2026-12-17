import { streamDropped } from './session-composer-logic'
import { mobileTheme } from '../theme'

/** Returns the minimum shell header height for the requested metadata rows.
 * @param hasHeaderMeta - Whether the shell renders a metadata row.
 * @returns The minimum header height in logical pixels.
 */
export function workspaceHeaderMinHeight(hasHeaderMeta: boolean): number {
  return mobileTheme.chrome.headerHeight + (hasHeaderMeta ? mobileTheme.chrome.headerMetaHeight : 0)
}

/** Returns the keyboard offset from the screen top to a shell content view.
 * @param topInset - The top safe-area inset reported by the device.
 * @param hasHeaderMeta - Whether the shell renders a metadata row.
 * @returns The keyboard offset in logical pixels.
 */
export function workspaceKeyboardVerticalOffset(topInset: number, hasHeaderMeta: boolean): number {
  const safeTop = Number.isFinite(topInset) && topInset > 0 ? topInset : 0
  return safeTop + workspaceHeaderMinHeight(hasHeaderMeta)
}

/**
 * Decides whether the shell prints its reconnect bar.
 *
 * An unpaired client has nothing to be disconnected from — the connect screen owns that
 * state — and a healthy stream needs no bar, so only a paired client with a dropped
 * stream shows one.
 *
 * @param args - Whether a paired connection exists and the reported stream status.
 * @returns True when the bar belongs on screen.
 */
export function shouldShowOfflineBar({ hasConnection, status }: { hasConnection: boolean; status: string }): boolean {
  return streamDropped({ hasConnection, status })
}

export type ConnectionBannerMode = 'hidden' | 'connecting' | 'syncing' | 'offline'

/**
 * Classifies live connection health for the shell header strip.
 *
 * @param args - Paired state, event-stream status, and active manual sync flag.
 * @returns Banner mode (`hidden` when healthy and idle or unpaired).
 */
export function connectionBannerState({
  hasConnection,
  status,
  syncing = false,
}: {
  hasConnection: boolean
  status: string
  syncing?: boolean
}): ConnectionBannerMode {
  if (!hasConnection) return 'hidden'
  if (streamDropped({ hasConnection, status })) return 'offline'
  if (status === 'connecting') return 'connecting'
  if (syncing) return 'syncing'
  return 'hidden'
}
