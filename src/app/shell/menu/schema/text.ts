import { TEXT_MENU_SUBMENUS, TEXT_STRIKETHROUGH_ITEM } from '@/app/forevector/text/keys'

import type { AppMenuGroupSchema } from './types'

/** The Text menu: character styles for the text being edited. */
export const TEXT_MENU: AppMenuGroupSchema = {
  label: 'Text',
  feature: 'document',
  paletteIcon: 'type',
  items: [
    { id: 'text.bold', label: 'Bold', shortcut: 'Mod+B' },
    { id: 'text.italic', label: 'Italic', shortcut: 'Mod+I' },
    { id: 'text.underline', label: 'Underline', shortcut: 'Mod+U' },
    // Forevector: Strikethrough, Alignment and Adjust, with Figma's keys (forevector/text/keys.ts).
    TEXT_STRIKETHROUGH_ITEM,
    { id: 'text.link', label: 'Add link' },
    { type: 'separator' },
    ...TEXT_MENU_SUBMENUS,
    // Forevector: the file's missing fonts, each with a replacement to pick.
    { type: 'separator' },
    { id: 'text.replace-fonts', label: 'Replace fonts…' }
  ]
}
