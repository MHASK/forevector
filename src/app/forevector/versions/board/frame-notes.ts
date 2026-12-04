import { computed, watch } from 'vue'

/**
 * Forevector: tells the canvas which top-level frames have an open task on them (`frameTasks`),
 * for each open tab's file, a branch's tab showing its main's tasks, and redraws the tabs when the
 * tasks change. Runs while the editor is open.
 */
import { setFrameNotes, type FrameNote } from '@open-pencil/core/canvas'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'

import type { EditorStore } from '@/app/editor/session'
import { taskFileKey } from '@/app/forevector/work/tasks/view/target'
import type { FileKey } from '@/app/forevector/work/types'
import { useWorkStore } from '@/app/forevector/work/use'
import { getTabsSnapshot } from '@/app/tabs'

import { branchShownIn } from '../app/tabs'
import { branchesOf } from '../model'
import { frameTasks, type FrameTask } from './frames'

function fileKeyOf(store: EditorStore): FileKey {
  const branch = branchShownIn(store)
  const shown = branch ? branchesOf(useWorkStore().snapshot.value).get(branch) : undefined
  return shown?.fileKey ?? taskFileKey(store)
}

function storeOf(graph: SceneGraph): EditorStore | null {
  for (const tab of getTabsSnapshot()) {
    if (tab.kind === 'document' && tab.store.graph === graph) return tab.store
  }
  return null
}

export function startFrameNotes(): () => void {
  const work = useWorkStore()
  const byFile = new Map<FileKey, Map<string, FrameTask>>()
  const snapshot = computed(() => work.snapshot.value)

  function tasksOn(fileKey: FileKey): Map<string, FrameTask> {
    let frames = byFile.get(fileKey)
    if (!frames) {
      frames = frameTasks(snapshot.value, fileKey)
      byFile.set(fileKey, frames)
    }
    return frames
  }

  setFrameNotes((graph: SceneGraph, node: SceneNode): FrameNote | null => {
    const parent = node.parentId ? graph.getNode(node.parentId) : undefined
    if (parent?.type !== 'CANVAS') return null
    const store = storeOf(graph)
    const task = store ? tasksOn(fileKeyOf(store)).get(node.id) : undefined
    return task ? { text: `#${task.number}`, glyph: task.stage } : null
  })

  // Redrawn as the tasks change, and as a tab learns which file it is: a branch's tab is known as
  // the branch only once it has opened, after its first draw.
  const shown = computed(() =>
    getTabsSnapshot()
      .map((tab) => (tab.kind === 'document' ? fileKeyOf(tab.store) : ''))
      .join('\n')
  )
  const stop = watch([snapshot, shown], ([next], [previous]) => {
    if (next !== previous) byFile.clear()
    for (const tab of getTabsSnapshot()) if (tab.kind === 'document') tab.store.requestRender()
  })

  return () => {
    stop()
    setFrameNotes(null)
  }
}
