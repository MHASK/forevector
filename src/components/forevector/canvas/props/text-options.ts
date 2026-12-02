/** The choices Typography offers, shared by an element's text and a canvas note's. */
import { uniq } from 'es-toolkit'
import IconTextCenter from '~icons/lucide/text-align-center'
import IconTextEnd from '~icons/lucide/text-align-end'
import IconTextJustify from '~icons/lucide/text-align-justify'
import IconTextStart from '~icons/lucide/text-align-start'

import { WEIGHT_NAMES } from '@/app/forevector/canvas/inspect'

const SYSTEM_FONTS = [
  'system-ui',
  'Inter',
  'Helvetica',
  'Arial',
  'Georgia',
  'Times New Roman',
  'Menlo'
]

/** The project's fonts first, then the ones every system has, each shown in itself. */
export function fontOptions(projectFonts: string[]) {
  return uniq([...projectFonts, ...SYSTEM_FONTS]).map((family) => ({
    value: family,
    label: family,
    preview: { fontFamily: family }
  }))
}

export const WEIGHT_OPTIONS = Object.entries(WEIGHT_NAMES).map(([value, label]) => ({
  value,
  label,
  hint: value
}))

export const TEXT_ALIGNS = [
  { value: 'left', title: 'Align left', icon: IconTextStart },
  { value: 'center', title: 'Align center', icon: IconTextCenter },
  { value: 'right', title: 'Align right', icon: IconTextEnd },
  { value: 'justify', title: 'Justify', icon: IconTextJustify }
] as const
