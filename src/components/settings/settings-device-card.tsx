import { SettingsFieldRow, type SettingsPicker } from '@/components/settings/settings-shared'
import { t as message } from '@/locale'
import { useKeepAwakePreferenceStore } from '@/state/keep-awake-preference'
import { showSnackbar } from '@/state/snackbar'
import { useEffect } from 'react'

export function SettingsKeepAwakeRow({
  onOpenPicker,
}: {
  readonly onOpenPicker: (picker: SettingsPicker | undefined) => void
}): React.JSX.Element {
  const hydrated = useKeepAwakePreferenceStore((state) => state.hydrated)
  const hydrate = useKeepAwakePreferenceStore((state) => state.hydrate)
  const keepAwake = useKeepAwakePreferenceStore((state) => state.keepAwakeWhileRunning)
  const setKeepAwake = useKeepAwakePreferenceStore((state) => state.setKeepAwakeWhileRunning)
  useEffect(() => {
    if (!hydrated) void hydrate()
  }, [hydrate, hydrated])
  return (
    <SettingsFieldRow
      description={message('settings.keepAwakeWhileRunningHint')}
      disabled={false}
      label={message('settings.keepAwakeWhileRunningTitle')}
      onPress={() =>
        onOpenPicker({
          title: message('settings.keepAwakeWhileRunningTitle'),
          value: keepAwake ? 'on' : 'off',
          options: [
            { value: 'on', label: message('settings.toggleOn') },
            { value: 'off', label: message('settings.toggleOff') },
          ],
          onSelect: (choice: string) => {
            onOpenPicker(undefined)
            void setKeepAwake(choice === 'on').then(() => {
              showSnackbar(message('settings.keepAwakeSaved'))
            })
          },
        })
      }
      value={message(keepAwake ? 'settings.toggleOn' : 'settings.toggleOff')}
    />
  )
}
