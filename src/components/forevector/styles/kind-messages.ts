import { computed } from 'vue'

import type { SharedStyleKind } from '@open-pencil/scene-graph'
import { useMessages } from '@open-pencil/vue/i18n'

/** The titles a kind of style goes by: its picker's, its editor's and its create form's. */
export function useStyleKindMessages() {
  const t = useMessages('panels/styles')
  return computed(() => {
    const m = t.value
    const color = {
      list: m.colorStyles,
      create: m.createColorStyle,
      edit: m.editColorStyle,
      fresh: m.newColorName
    }
    return {
      fill: color,
      stroke: color,
      text: {
        list: m.textStyles,
        create: m.createTextStyle,
        edit: m.editTextStyle,
        fresh: m.newTextName
      },
      effect: {
        list: m.effectStyles,
        create: m.createEffectStyle,
        edit: m.editEffectStyle,
        fresh: m.newEffectName
      },
      grid: {
        list: m.gridStyles,
        create: m.createGridStyle,
        edit: m.editGridStyle,
        fresh: m.newGridName
      }
    } satisfies Record<
      SharedStyleKind,
      { list: string; create: string; edit: string; fresh: string }
    >
  })
}
