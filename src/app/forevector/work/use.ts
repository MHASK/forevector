/**
 * Forevector: which work store the app reads. One store serves the whole app, installed once at
 * start with `setWorkStore`; until then it is an empty store in memory. A story or test hands its
 * own to a subtree with `provideWorkStore`.
 */
import { hasInjectionContext, inject, provide, shallowRef, type InjectionKey } from 'vue'

import { createMemoryWorkStore } from './memory'
import type { WorkStore } from './types'

const WORK_STORE: InjectionKey<WorkStore> = Symbol('work-store')

const installed = shallowRef<WorkStore | null>(null)

/** Makes `store` the app's work store; install it before Home first draws, since parts keep theirs. */
export function setWorkStore(store: WorkStore): void {
  installed.value = store
}

/** Hands `store` to this component's subtree in place of the app's. */
export function provideWorkStore(store: WorkStore): void {
  provide(WORK_STORE, store)
}

/** The work store this component sees, or the app's outside component setup. */
export function useWorkStore(): WorkStore {
  const provided = hasInjectionContext() ? inject(WORK_STORE, null) : null
  if (provided) return provided
  installed.value ??= createMemoryWorkStore()
  return installed.value
}
