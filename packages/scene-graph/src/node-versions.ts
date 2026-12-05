import { CORNER_FIELDS } from './fields/appearance'
import { SIZE_FIELDS } from './fields/geometry'
import { TEXT_LAYOUT_FIELDS, TEXT_SHAPING_FIELDS } from './fields/text'
import type { SceneGraph } from './graph'
import type { SceneNode } from './types'

/**
 * Per-layer versions of what a renderer caches from a layer and must make again when
 * it changes: a text's layout (its glyphs and lines) and a shape's geometry (its paths). Each
 * moves on whenever its inputs change, edited, previewed, laid out or a collaborator's, so a
 * cache keyed by it never draws a stale text or path; fonts arriving move every text's on.
 * Versions only grow; compare a layer's version with the one it had, not across layers.
 */
export class NodeVersions {
  private readonly text = new Map<string, number>()
  private readonly geometry = new Map<string, number>()
  private fonts = 0
  private readonly stop: () => void

  constructor(graph: SceneGraph) {
    const changed = (id: string, changes: Partial<SceneNode>) => this.changed(id, changes)
    this.stop = graph.onNodeEvents({
      updated: changed,
      previewUpdated: changed,
      deleted: (id) => {
        this.text.delete(id)
        this.geometry.delete(id)
      }
    })
  }

  /** The version of layer `id`'s text layout. */
  textLayout(id: string): number {
    return (this.text.get(id) ?? 0) + this.fonts
  }

  /** The version of layer `id`'s geometry: its vector network, paths, corners and size. */
  geometryOf(id: string): number {
    return this.geometry.get(id) ?? 0
  }

  /** Fonts became available, or were replaced: every text may lay out anew. */
  fontsChanged(): void {
    this.fonts++
  }

  dispose(): void {
    this.stop()
  }

  private changed(id: string, changes: Partial<SceneNode>) {
    let text = false
    let geometry = false
    for (const key of Object.keys(changes)) {
      if (TEXT_KEYS.has(key)) text = true
      if (GEOMETRY_KEYS.has(key)) geometry = true
    }
    if (text) this.text.set(id, (this.text.get(id) ?? 0) + 1)
    if (geometry) this.geometry.set(id, (this.geometry.get(id) ?? 0) + 1)
  }
}

const TEXT_KEYS: ReadonlySet<string> = new Set([
  ...TEXT_SHAPING_FIELDS,
  ...TEXT_LAYOUT_FIELDS,
  'textTruncation',
  'derivedTextGlyphs'
])

const GEOMETRY_KEYS: ReadonlySet<string> = new Set([
  ...SIZE_FIELDS,
  ...CORNER_FIELDS,
  'vectorNetwork',
  'fillGeometry',
  'strokeGeometry',
  'arcData',
  'pointCount',
  'starInnerRadius',
  'innerRadius',
  'booleanOperation',
  'strokeWeight',
  'strokeCap',
  'strokeJoin',
  'strokeMiterLimit',
  'strokeAlign'
])
