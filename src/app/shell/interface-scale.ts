import { computed } from 'vue'

import { desktopInterfaceScale } from '@/app/forevector/interface-scale/state'
import { appPreferences, updateInterfaceScale } from '@/app/settings/preferences/store'
import { IS_TAURI } from '@/constants'

/**
 * Application chrome only: document coordinates and canvas zoom never use this preference.
 * Forevector: the desktop app zooms its whole window instead (`forevector/interface-scale`), so
 * there the root font size stays at 100%.
 */
export const interfaceScalePreference = computed({
  get: () => (IS_TAURI ? 100 : appPreferences.value.appearance.interfaceScale),
  set: updateInterfaceScale
})

export function interfaceScaleFactor(): number {
  // Forevector: in the desktop app, the window's interface scale.
  return (IS_TAURI ? desktopInterfaceScale.value : interfaceScalePreference.value) / 100
}
