/**
 * The document's changes as the GPU scene takes them, once a frame. The page shown
 * gets its layers' changed fields, to apply to its kept build; every change also counts against
 * its page's version, so the builds kept of other pages are built again when next shown. A change
 * on no page counts for every page.
 */
import { ChangeCollector } from '@onnich/gpu-renderer'
import type { SceneGraph } from '@onnich/scene-graph'

export class PageVersions {
  private readonly counts = new Map<string, number>()
  private everywhere = 0
  private readonly changes: ChangeCollector

  constructor(private readonly graph: SceneGraph) {
    this.changes = new ChangeCollector(graph)
  }

  /** Notes a change the document's events do not carry, as a rotation being previewed. */
  add(id: string, keys: Iterable<string>): void {
    this.changes.add(id, keys)
  }

  /** Changes not taken yet. */
  get pending(): number {
    return this.changes.size
  }

  /**
   * The changes since the last take, each layer's fields; their pages' versions move on. `holds`
   * says whether the page shown holds a layer, so finding its page costs nothing; the others'
   * pages are found once per parent, as a page loading adds many layers to few.
   */
  take(shownPageId: string, holds: (id: string) => boolean): Map<string, Set<string>> {
    const fields = this.changes.take()
    if (fields.size === 0) return fields
    const pages = new Set<string>()
    const found = new Map<string, string | null>()
    let everywhere = false
    for (const id of fields.keys()) {
      if (holds(id)) {
        pages.add(shownPageId)
        continue
      }
      const page = this.pageOf(id, found)
      if (page) pages.add(page)
      else if (page === null) everywhere = true
    }
    for (const page of pages) this.counts.set(page, (this.counts.get(page) ?? 0) + 1)
    if (everywhere) this.everywhere++
    return fields
  }

  /** The page holding `id`, null for none, undefined when it is gone; memoized in `found`. */
  private pageOf(id: string, found: Map<string, string | null>): string | null | undefined {
    const node = this.graph.getNode(id)
    if (!node) return undefined
    if (node.type === 'CANVAS') return node.id
    if (!node.parentId) return null
    const known = found.get(node.parentId)
    if (known !== undefined) return known
    const page = this.pageOf(node.parentId, found) ?? null
    found.set(node.parentId, page)
    return page
  }

  of(pageId: string): string {
    return `${this.counts.get(pageId) ?? 0}.${this.everywhere}`
  }

  dispose(): void {
    this.changes.dispose()
  }
}
