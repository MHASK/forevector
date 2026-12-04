import type { SceneGraph } from '@open-pencil/scene-graph'
import { siblingOrderKeys } from '@open-pencil/scene-graph/order-keys'

/**
 * Forevector: styles' positions on the internal canvas. A style's place there is its place in
 * the Local styles list, so one made or moved in the file is keyed where it stands, and one that
 * cannot keep the key the archive saved is written; the others keep theirs.
 */
export function stylePositions(
  graph: SceneGraph,
  records: Set<string>,
  orderKeys: Map<string, string>
) {
  const styles = [...records].flatMap((id) => {
    const node = graph.getNode(id)
    return node?.sharedStyleType ? [node] : []
  })
  for (const style of styles)
    if (style.source.orderKey) orderKeys.set(style.id, style.source.orderKey)
  if (styles.length === 0) return
  const internal = graph.getPages(true).find((page) => page.internalOnly)
  const children = internal ? graph.getChildren(internal.id) : []
  const keys = siblingOrderKeys(children.map((child) => child.source.orderKey))
  children.forEach((child, index) => {
    if (child.sharedStyleType === null) return
    orderKeys.set(child.id, keys[index])
    if (keys[index] !== child.source.orderKey) records.add(child.id)
  })
  // A style kept elsewhere than the internal canvas goes after its records.
  const placed = styles.filter((style) => !orderKeys.has(style.id))
  if (placed.length === 0) return
  const saved = children.map((child) => orderKeys.get(child.id) ?? child.source.orderKey)
  const after = siblingOrderKeys([...saved, ...placed.map(() => undefined)])
  placed.forEach((style, index) => orderKeys.set(style.id, after[saved.length + index]))
}
