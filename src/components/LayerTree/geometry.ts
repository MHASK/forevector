import { computed } from 'vue'

import { remToPx } from '@/app/shell/root-font-size'
import {
  LAYER_INDENT_REM,
  LAYER_NAME_START_REM,
  LAYER_PART_REM,
  LAYER_ROW_END_REM,
  LAYER_ROW_REM
} from '@/theme/forevector/left-pane'

// Virtualized offsets, both display/rename rows and the drop indicator must use the same geometry.
// It is in rem so the rows follow the interface size; scroll math and the virtualizer take pixels.
// Forevector: the rows are Aura's file tree (theme/forevector/left-pane.ts): 28 tall, touching,
// 16 more in for each level, a 12px chevron, a 14px glyph and 6 between them.
const ROW_HEIGHT_REM = LAYER_ROW_REM
const INDENT_REM = LAYER_INDENT_REM

const rowPartRem = {
  '--layer-row-gap': LAYER_PART_REM.gap,
  '--layer-row-disclosure': LAYER_PART_REM.disclosure,
  '--layer-row-icon': LAYER_PART_REM.icon,
  '--layer-row-issue-mark': 1,
  '--layer-row-action': LAYER_PART_REM.action,
  '--layer-row-action-gap': LAYER_PART_REM.actionGap,
  '--layer-row-badge-gap': 0.375,
  '--layer-row-badge-padding': 0.375,
  '--layer-row-badge-text': 0.625,
  '--layer-row-name-fade': 1.25
} as const

const BADGE_BORDER_PX = 1

export const layerRowPartSizes: Record<string, string> = {
  ...Object.fromEntries(Object.entries(rowPartRem).map(([name, rem]) => [name, `${rem}rem`])),
  '--layer-row-badge-border': `${BADGE_BORDER_PX}px`
}

/** The layer tree's row geometry in pixels at the current interface size. */
export function useLayerTreeGeometry() {
  return {
    rowHeight: computed(() => remToPx(ROW_HEIGHT_REM)),
    indent: computed(() => remToPx(INDENT_REM)),
    // Forevector: the row's start, chevron, glyph and gaps, as left-pane.ts lays them.
    nameStart: computed(() => remToPx(LAYER_NAME_START_REM)),
    /** After the trailing block's last part: its end padding and the row's gap before it. */
    rowEnd: computed(() => remToPx(LAYER_ROW_END_REM)),
    trailingGap: computed(() => remToPx(rowPartRem['--layer-row-gap'])),
    issueMark: computed(() => remToPx(rowPartRem['--layer-row-issue-mark'])),
    buttons: computed(() =>
      remToPx(2 * rowPartRem['--layer-row-action'] + rowPartRem['--layer-row-action-gap'])
    ),
    /** Space a variable mode badge takes besides its text. */
    badge: computed(
      () =>
        remToPx(rowPartRem['--layer-row-badge-gap'] + 2 * rowPartRem['--layer-row-badge-padding']) +
        2 * BADGE_BORDER_PX
    ),
    badgeTextSize: computed(() => remToPx(rowPartRem['--layer-row-badge-text'])),
    nameFadeWidth: computed(() => remToPx(rowPartRem['--layer-row-name-fade']))
  }
}
