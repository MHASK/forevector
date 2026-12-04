/**
 * Forevector: View › Interface scale in the app's menus (`src/app/shell/menu/schema/view.ts`):
 * its labels, its actions, and its first item, which shows the scale. The schema shows it only in
 * the desktop app (`desktop`).
 */
import type { MenuEntry } from '@open-pencil/vue/editor/menu-model'
import type { MessagesOf } from '@open-pencil/vue/i18n'

import {
  INTERFACE_SCALE_CURRENT_ID,
  desktopInterfaceScale,
  formatInterfaceScale,
  makeInterfaceLarger,
  makeInterfaceSmaller,
  resetInterfaceScale
} from './state'

export { INTERFACE_SCALE_CURRENT_ID }

export const INTERFACE_SCALE_MENU_LABEL_KEYS: Record<string, keyof MessagesOf<'menu'>> = {
  'interface-scale': 'interfaceScale',
  'interface-scale-reset': 'interfaceScaleReset',
  'interface-scale-larger': 'interfaceScaleLarger',
  'interface-scale-smaller': 'interfaceScaleSmaller'
}

export function interfaceScaleMenuActions(): Record<string, () => void> {
  return {
    'interface-scale-reset': resetInterfaceScale,
    'interface-scale-larger': makeInterfaceLarger,
    'interface-scale-smaller': makeInterfaceSmaller
  }
}

/**
 * The first item, greyed out with the scale as its label. It has no menu id, so the command
 * palette, which lists what the menus can do, leaves it out.
 */
export function interfaceScaleCurrentEntry(locale: string): MenuEntry {
  return { label: formatInterfaceScale(desktopInterfaceScale.value, locale), disabled: true }
}
