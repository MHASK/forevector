import { type ComputedRef, type InjectionKey, inject, provide } from 'vue'

export type RowAlign = 'auto' | 'center' | 'end' | 'start'

/** What the layer rows share with the list that draws them. */
export interface LayerRowsContext {
  /** Each row's depth, top to bottom, the drawn and the rest alike. */
  levels: ComputedRef<readonly number[]>
  /** The layer whose row Tab reaches the list on. */
  tabStop: ComputedRef<unknown>
  /** Keeps Tab on the row last focused. */
  setTabStop: (key: unknown) => void
  /** Scrolls a row into view, drawn or not, and focuses it. */
  focusRow: (index: number, align: RowAlign) => void
  /** Adds a letter to the search the rows' names are matched by, from the row at `index`. */
  search: (text: string, index: number) => void
}

const LAYER_ROWS: InjectionKey<LayerRowsContext> = Symbol('layer-rows')

export function provideLayerRows(context: LayerRowsContext): void {
  provide(LAYER_ROWS, context)
}

export function injectLayerRows(): LayerRowsContext {
  const context = inject(LAYER_ROWS, null)
  if (!context) throw new Error('[tomadora] A layer row is drawn outside its list')
  return context
}
