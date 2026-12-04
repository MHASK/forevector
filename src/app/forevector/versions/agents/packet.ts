/**
 * Forevector: what an Own-copy run hands over when it finishes on its branch (`plans/diff.md`,
 * "Simplified for design"): the run's summary, the screens it changed, and a link to its chat.
 * Pure over a `SceneGraph` and E's `ChangeSet`, so tests build one without a renderer.
 */
import type { SceneGraph } from '@open-pencil/scene-graph'

import type { ChangeSet, FrameChange } from '@/app/forevector/versions/engine/types'

import type { PacketFrame, ReviewPacket } from './types'

/** At most this many screens a packet lists; the rest are counted. */
export const PACKET_FRAMES_KEPT = 24

/** The top-level frame a layer is in: its ancestor whose parent is a page; null for a page. */
export function frameOf(graph: SceneGraph, nodeId: string): string | null {
  let node = graph.getNode(nodeId)
  while (node) {
    const parent = node.parentId ? graph.getNode(node.parentId) : undefined
    if (!parent) return null
    if (parent.type === 'CANVAS') return node.id
    node = parent
  }
  return null
}

/** The top-level frames some layers are in, in the order first met, pages left out. */
export function framesOfNodes(graph: SceneGraph, nodeIds: Iterable<string>): string[] {
  const frames = new Set<string>()
  for (const id of nodeIds) {
    const frame = frameOf(graph, id)
    if (frame) frames.add(frame)
  }
  return [...frames]
}

/** The screens a change set touched, effects included, deleted ones left out. */
export function changedFrameIds(changeSet: ChangeSet): string[] {
  return changeSet.frames.filter((frame) => frame.status !== 'deleted').map((frame) => frame.id)
}

function packetFrame(frame: FrameChange): PacketFrame {
  return { id: frame.id, name: frame.name, pageId: frame.pageId, status: frame.status }
}

/**
 * The screens a packet lists: the change set's, the run's own changes first and screens reached
 * only through shared pieces after, or, while no change set could be made, the frames its calls
 * named.
 */
export function packetFrames(
  source: { changeSet: ChangeSet } | { graph: SceneGraph; frameIds: readonly string[] }
): { frames: PacketFrame[]; more: number } {
  const frames =
    'changeSet' in source
      ? source.changeSet.frames
          .toSorted((a, b) => Number(a.status === 'affected') - Number(b.status === 'affected'))
          .map(packetFrame)
      : source.frameIds.flatMap((id): PacketFrame[] => {
          const node = source.graph.getNode(id)
          const pageId = node?.parentId
          if (!node || !pageId) return []
          return [{ id, name: node.name || id, pageId, status: 'modified' }]
        })
  return {
    frames: frames.slice(0, PACKET_FRAMES_KEPT),
    more: Math.max(0, frames.length - PACKET_FRAMES_KEPT)
  }
}

/** Everything a packet holds besides what the run said, which is its summary. */
export interface PacketInput {
  readonly branch: string
  readonly round: number
  readonly frames: { frames: PacketFrame[]; more: number }
  readonly transcript: ReviewPacket['transcript']
  readonly at: number
}

export function reviewPacket(input: PacketInput): ReviewPacket {
  return {
    branch: input.branch,
    round: input.round,
    frames: input.frames.frames,
    moreFrames: input.frames.more,
    transcript: input.transcript,
    at: input.at
  }
}
