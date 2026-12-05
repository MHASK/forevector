import { isEqual } from 'es-toolkit'
import { computed, type ComputedRef } from 'vue'

/**
 * A computed that keeps its value while each new one equals it, so what reads it
 * updates only when it changes, not for each copy of it. Every change to the document made
 * fresh lists and objects of the panel's values, and the panel drew again for each key typed.
 * Only for plain data: an object the graph changes in place always equals itself.
 */
export function equalComputed<T>(fn: () => T): ComputedRef<T> {
  return computed((previous?: T) => {
    const next = fn()
    return previous !== undefined && isEqual(previous, next) ? previous : next
  })
}
