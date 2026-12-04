/**
 * Forevector: hashes of a frame's state, for Viewed marks (`FrameChange.viewKey`) and the render
 * cache. Equal states hash equal on one device; the hash is not a cross-version format.
 */
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js'

import type { SceneGraph } from '@open-pencil/scene-graph'

import { entryOf } from './codec'
import { isPropertyField } from './fields'
import { storedFields } from './snapshot'
import type { DocSnapshot, EncodedValue, SnapshotNode } from './types'

const SHORT_HASH = 24

/** The root's place on the canvas: arranging frames is not a change to one. */
const ROOT_PLACE: ReadonlySet<string> = new Set(['x', 'y'])

/**
 * The fields a review sees: properties only, without derived caches and bookkeeping (a layout
 * pass or a sync must not make a frame look changed), and without the root's canvas place.
 */
function reviewedFields(
  fields: Record<string, EncodedValue>,
  isRoot: boolean
): Record<string, EncodedValue> {
  const out: Record<string, EncodedValue> = {}
  for (const key of Object.keys(fields).sort()) {
    if (!isPropertyField(key) || (isRoot && ROOT_PLACE.has(key))) continue
    out[key] = fields[key]
  }
  return out
}

function hashNodes(
  rootId: string,
  nodes: Iterable<Pick<SnapshotNode, 'id' | 'type' | 'childIds' | 'fields'>>
): string {
  const hash = sha256.create()
  for (const node of nodes) {
    hash.update(utf8ToBytes(`${node.id}|${node.type}|${node.childIds.join(',')}|`))
    hash.update(utf8ToBytes(JSON.stringify(reviewedFields(node.fields, node.id === rootId))))
  }
  return bytesToHex(hash.digest()).slice(0, SHORT_HASH)
}

function* subtree<T extends { childIds: string[] }>(
  root: T | undefined,
  lookup: (id: string) => T | undefined
): Generator<T> {
  if (!root) return
  const stack = [root]
  const seen = new Set<T>()
  for (let node = stack.pop(); node; node = stack.pop()) {
    if (seen.has(node)) continue
    seen.add(node)
    yield node
    for (let i = node.childIds.length - 1; i >= 0; i--) {
      const child = lookup(node.childIds[i])
      if (child) stack.push(child)
    }
  }
}

/** The hash of a frame's subtree as a snapshot holds it; '' when it is not there. */
export function snapshotFrameKey(snapshot: DocSnapshot, frameId: string): string {
  const root = entryOf(snapshot.nodes, frameId)
  if (!root) return ''
  return hashNodes(
    frameId,
    subtree(root, (id) => entryOf(snapshot.nodes, id))
  )
}

/** The hash of a frame's subtree in a live graph; '' when it is not there. */
export function frameStateKey(graph: SceneGraph, frameId: string): string {
  const root = graph.getNode(frameId)
  if (!root) return ''
  const nodes = subtree(root, (id) => graph.getNode(id))
  return hashNodes(
    frameId,
    (function* () {
      for (const node of nodes) {
        yield { id: node.id, type: node.type, childIds: node.childIds, fields: storedFields(node) }
      }
    })()
  )
}
