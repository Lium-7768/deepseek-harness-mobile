import type { KeychainAccessibilityConstant, SecureStoreOptions } from 'expo-secure-store'

export interface SecureStoreAccessibilitySource {
  readonly AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY?: KeychainAccessibilityConstant | undefined
}

/**
 * Device-bound Keychain / Keystore policy for paired gateway credentials and session selection.
 *
 * `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` prevents bearer tokens from migrating across devices via
 * iCloud or encrypted backups while still allowing background notification quick-action handlers
 * to read credentials when the phone is locked after its first boot unlock.
 */
export function deviceBoundSecureStoreOptions(mod: SecureStoreAccessibilitySource): SecureStoreOptions | undefined {
  const accessible = mod.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY
  return accessible === undefined ? undefined : { keychainAccessible: accessible }
}
