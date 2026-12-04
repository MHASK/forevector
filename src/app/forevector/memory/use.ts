import { computed, shallowRef, watch } from 'vue'

import { useActiveEditorStoreRef, type EditorStore } from '@/app/editor/active-store'

import { canEditMemory, designMemoryOf } from './document'
import { EMPTY_MEMORY, type DesignMemory } from './model'

/**
 * Forevector: the open document's design memory as the Brand pane shows it, following the active
 * editor. It is read again whenever the document node changes: here, from a collaborator in the
 * room, or by an agent's tool call.
 */
export function useDesignMemory() {
  const storeRef = useActiveEditorStoreRef()
  const memory = shallowRef<DesignMemory>(EMPTY_MEMORY)
  let bound: EditorStore | null = null
  let unsubscribe: (() => void) | null = null

  function refresh() {
    memory.value = bound ? designMemoryOf(bound) : EMPTY_MEMORY
  }

  function bind(store: EditorStore | undefined) {
    if ((store ?? null) === bound) return
    unsubscribe?.()
    unsubscribe = null
    bound = store ?? null
    refresh()
    if (!store) return
    const stops = [
      store.onEditorEvent('node:updated', (id) => {
        if (id === store.graph.rootId) refresh()
      }),
      // A collaboration room can bring its own document node, with its own memory.
      store.onEditorEvent('node:created', (node) => {
        if (node.parentId === null) queueMicrotask(refresh)
      }),
      store.onEditorEvent('graph:replaced', refresh)
    ]
    unsubscribe = () => {
      for (const stop of stops) stop()
    }
  }

  watch(storeRef, bind, { immediate: true, flush: 'sync' })

  return {
    memory,
    /** Whether this tab may change the memory: false in a read-only document. */
    editable: computed(() => (storeRef.value ? canEditMemory(storeRef.value) : false)),
    /** The editor the memory is read from and written to now. */
    store: () => bound,
    /** The same editor, for what a template follows, such as its selection. */
    editor: storeRef,
    openSuggestions: computed(() =>
      memory.value.suggestions.filter((suggestion) => suggestion.state === 'open')
    )
  }
}
