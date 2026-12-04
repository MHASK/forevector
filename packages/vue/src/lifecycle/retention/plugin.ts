import { getCurrentScope, nextTick, onActivated, onBeforeUnmount, onDeactivated } from 'vue'
import type { Plugin } from 'vue'

import { registerPanelScope } from './canvas-first'
import { installRetainedScopes, useRetainedActivity } from './context'
import { holdDrawingWhileAway } from './hold'

/**
 * Installs per-component suspension inside explicitly opted-in KeepAlive trees.
 * Vue component scopes are detached: pausing only the root leaves children running.
 * Requires Vue's Options API (enabled by default) for the beforeCreate mixin hook.
 */
export function createRetainedScopePlugin(): Plugin {
  return {
    install(app) {
      installRetainedScopes(app)
      app.mixin({
        beforeCreate() {
          const active = useRetainedActivity()
          const scope = getCurrentScope()
          if (!active || !scope) return
          // Forevector: what the panel last drew stays while it is put away (`hold.ts`).
          const held = holdDrawingWhileAway(active)
          // Forevector: paused while the canvas shows a press first (`canvas-first.ts`).
          const unregister = registerPanelScope(scope, active)
          let generation = 0
          onDeactivated(() => {
            held?.putAway()
            const ticket = ++generation
            // Let cancellation and popup cleanup render once before suspending.
            void nextTick(() => {
              if (ticket === generation && !active.value && scope.active) scope.pause()
            })
          })
          onActivated(() => {
            generation++
            scope.resume()
            held?.broughtBack()
          })
          onBeforeUnmount(() => {
            generation++
            unregister()
          })
        }
      })
    }
  }
}
