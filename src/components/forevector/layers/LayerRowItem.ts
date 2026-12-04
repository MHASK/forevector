import { injectTreeRootContext } from 'reka-ui'
import {
  cloneVNode,
  computed,
  defineComponent,
  mergeProps,
  type PropType,
  type SlotsType,
  type VNode
} from 'vue'

import { useLayerTree } from '@open-pencil/vue/primitives/LayerTree'

import { rowKeyAction } from './row-keys'
import { injectLayerRows } from './rows-context'

/**
 * Forevector: a layer row as the tree's item, in place of Reka's `TreeItem`. Reka's item and
 * the roving-focus item inside it came with a collection entry, two primitives and a dozen
 * watchers and computeds per row, which a selection that opens a layer's parents paid for every
 * row it then drew. This one sets the row's tree attributes on the row's own element, keeps the
 * tab stop on the row last focused, and answers Reka's tree keys (`row-keys.ts`), moving through
 * rows the list has not drawn as well. A click or Enter selects through `select`.
 */
export default defineComponent({
  name: 'LayerRowItem',
  inheritAttrs: false,
  props: {
    value: { type: Object as PropType<Record<string, unknown>>, required: true },
    level: { type: Number, required: true },
    hasChildren: { type: Boolean, default: false }
  },
  emits: {
    select: (event: KeyboardEvent | MouseEvent) => event instanceof Event
  },
  slots: Object as SlotsType<{ default: { isExpanded: boolean } }>,
  setup(props, { attrs, slots, emit }) {
    const tree = injectTreeRootContext()
    const rows = injectLayerRows()
    const layers = useLayerTree()
    const key = computed(() => tree.getKey(props.value))
    const expanded = computed(() => tree.expandedKeys.value.has(key.value))
    const selected = computed(() => layers.selectedIds.value.has(key.value))
    const tabStop = computed(() => rows.tabStop.value === key.value)

    function onKeydown(event: KeyboardEvent) {
      const row = event.currentTarget
      if (event.target !== row || !(row instanceof HTMLElement)) return
      const index = Number(row.dataset.index)
      const action = rowKeyAction(
        event,
        { index, level: props.level, hasChildren: props.hasChildren, expanded: expanded.value },
        rows.levels.value,
        tree.dir.value
      )
      if (!action) return
      // Typing finds a row and leaves the letter to whatever else listens for it.
      if (action.type === 'search') {
        rows.search(action.text, index)
        return
      }
      event.preventDefault()
      if (action.type === 'select') emit('select', event)
      else if (action.type === 'toggle') tree.onToggle(props.value)
      else if (action.type === 'focus') rows.focusRow(action.index, 'auto')
    }

    function onClick(event: MouseEvent) {
      event.stopPropagation()
      emit('select', event)
    }

    function onFocus() {
      rows.setTabStop(key.value)
    }

    return (): VNode | null => {
      const row = slots.default({ isExpanded: expanded.value }).at(0)
      if (!row) return null
      return cloneVNode(
        row,
        mergeProps(attrs, {
          role: 'treeitem',
          'aria-selected': selected.value,
          'aria-expanded': props.hasChildren ? expanded.value : undefined,
          'aria-level': props.level,
          'data-indent': props.level,
          'data-expanded': expanded.value ? '' : undefined,
          tabindex: tabStop.value ? 0 : -1,
          onKeydown,
          onClick,
          onFocus
        }),
        true
      )
    }
  }
})
