import type { SceneGraph } from '@open-pencil/scene-graph'

import { READY_STATE_ID, readHandoff } from '@/app/forevector/handoff/record'

import type { ReadyMark } from './entries'

/**
 * Forevector: the frames and sections a document holds marked Ready for dev, from the records the
 * marks keep on them (`handoff/record.ts`): top-level layers of each loaded page, and the layers
 * of sections, where frames marked for handoff live.
 */
export function readyMarks(graph: Pick<SceneGraph, 'getPages' | 'getChildren'>): ReadyMark[] {
  const marks: ReadyMark[] = []
  const visit = (parentId: string, depth: number) => {
    for (const node of graph.getChildren(parentId)) {
      const record = readHandoff(node)
      if (record?.state === READY_STATE_ID) {
        marks.push({ nodeId: node.id, name: node.name, by: record.by, at: record.at })
      }
      if (node.type === 'SECTION' && depth < 8) visit(node.id, depth + 1)
    }
  }
  for (const page of graph.getPages()) visit(page.id, 0)
  return marks
}
