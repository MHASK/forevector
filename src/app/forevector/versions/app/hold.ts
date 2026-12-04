/**
 * Forevector: a file edited alone changes main only by merge; a shared file, one in a room, is
 * edited on main live (`auto.ts`). What keeps an edit to a lone main off main:
 * - merges write into main's tab as main's own (`withMainWrites`); every other local edit to a
 *   main edited alone branches (`auto.ts`);
 * - a room a tab is in follows it through a gate (`roomEditGate`, used by
 *   `src/app/collab/editor.ts`). A tab in a room never branches on edit, so its gates stay open;
 *   when a tab that left its rooms branches, the gates they still hold close, before the edit
 *   changes anything, so they keep main as it was. A room the tab opens later has a gate of its
 *   own and hears it as usual.
 */
import type { SceneGraph } from '@open-pencil/scene-graph'

import type { EditorStore } from '@/app/editor/session'

const merging = new WeakMap<EditorStore, number>()

/** Runs `write` as a merge into main, which the auto-branch does not take for an edit. */
export function withMainWrites<T>(store: EditorStore, write: () => T): T {
  merging.set(store, (merging.get(store) ?? 0) + 1)
  try {
    return write()
  } finally {
    const left = (merging.get(store) ?? 1) - 1
    if (left > 0) merging.set(store, left)
    else merging.delete(store)
  }
}

/** Whether main's tab is taking a merge now. */
export function writesToMain(store: EditorStore): boolean {
  return merging.has(store)
}

/** One room's hold on a tab: what it follows, and main as it was once it is closed. */
interface Gate {
  held: SceneGraph | null
  readonly stops: Set<() => void>
}

const gates = new WeakMap<EditorStore, Set<Gate>>()
const adopting = new WeakMap<EditorStore, number>()

/** How a room follows a tab, through a gate that an edit to main closes (`holdRoomEdits`). */
export interface RoomEditGate {
  /** The graph the room sees: the tab's, or main as it was once the gate is closed. */
  graph(live: SceneGraph): SceneGraph
  /** Keeps a subscription to the tab's events, which closing the gate ends. */
  follow(stop: () => void): () => void
  /** Runs what the room applies as no edit of the tab's, as its own changes arriving. */
  adopt<T>(apply: () => T): T
}

/** A gate for a room that starts following `store`. */
export function roomEditGate(store: EditorStore): RoomEditGate {
  const gate: Gate = { held: null, stops: new Set() }
  const open = gates.get(store) ?? new Set<Gate>()
  open.add(gate)
  gates.set(store, open)
  return {
    graph: (live) => gate.held ?? live,
    follow(stop) {
      if (gate.held) {
        stop()
        return () => undefined
      }
      gate.stops.add(stop)
      return () => {
        if (!gate.stops.delete(stop)) return
        stop()
      }
    },
    adopt(apply) {
      adopting.set(store, (adopting.get(store) ?? 0) + 1)
      try {
        return apply()
      } finally {
        const left = (adopting.get(store) ?? 1) - 1
        if (left > 0) adopting.set(store, left)
        else adopting.delete(store)
      }
    }
  }
}

/**
 * Closes every gate the tab's rooms hold now: they stop hearing its edits and see `main`, main
 * as it was before the edit, from here on. Rooms the tab opens later are not held.
 */
export function holdRoomEdits(store: EditorStore, main: SceneGraph): void {
  for (const gate of gates.get(store) ?? []) {
    gate.held = main
    for (const stop of gate.stops) stop()
    gate.stops.clear()
  }
  gates.delete(store)
}

/** Whether a room is applying its own changes to the tab now. */
export function adoptingRoomChanges(store: EditorStore): boolean {
  return adopting.has(store)
}
