/**
 * Forevector: telling a layer's own change from one it received (diff.md rule 2: count causes,
 * not effects). A field changed as an effect when:
 * - its component's layer changed it to the same value (component → instances);
 * - the style it uses changed that field (style → layers);
 * - the variable it stays bound to changed what it resolves to (variable → bound layers);
 * - layout gives it: a place in an auto layout flow, a hug or fill size (parent → reflow).
 */
import type { SceneNode, SharedStyleKind } from '@open-pencil/scene-graph'
import { layoutSizingInParent, type LayoutSizingAxis } from '@open-pencil/scene-graph/layout'
import { SHARED_STYLE_FIELDS, sharedStyleRefKey } from '@open-pencil/scene-graph/shared-styles'

import { encodedEqual, entryOf, isEncodedObject } from '../codec'
import { materializeNode } from '../snapshot'
import type { EffectKind, EncodedValue, SnapshotNode } from '../types'
import { fieldOf, type Side } from './side'
import { inOrderedFlow } from './tree'

export const POSITION_KEYS: ReadonlySet<string> = new Set(['x', 'y'])
const MAX_NESTING = 32

/** Layer field → the style reference that gives it, and the style's field it comes from. */
const STYLE_LINKS = new Map<string, { ref: string; from: string }>()
for (const [kind, fields] of Object.entries(SHARED_STYLE_FIELDS)) {
  const ref = sharedStyleRefKey(kind as SharedStyleKind)
  for (const field of fields)
    STYLE_LINKS.set(field, { ref, from: kind === 'stroke' ? 'fills' : field })
}

export function stringOf(value: EncodedValue | undefined): string | null {
  return typeof value === 'string' && value !== '' ? value : null
}

/** What gave a field its change: the effect's kind and its cause, when found. */
export interface Received {
  kind: EffectKind
  /** A piece id; for `layout`, null until the layout cause is looked up. */
  causeId: string | null
}

export class EffectClassifier {
  private readonly causeMemo = new Map<string, string | null>()
  private readonly materialized = new Map<string, SceneNode>()

  constructor(
    private readonly base: Side,
    private readonly branch: Side,
    private readonly variableCauses: ReadonlyMap<string, ReadonlySet<string>>
  ) {}

  /** How `key` of a layer that exists on both sides reached its branch value, if as an effect. */
  received(b: SnapshotNode, r: SnapshotNode, key: string): Received | null {
    const instance = this.instanceCause(r.id, key)
    if (instance) return { kind: 'instance', causeId: instance }
    const style = this.styleCause(b, r, key)
    if (style) return { kind: 'style', causeId: style }
    const variable = this.variableCause(b, r, key)
    if (variable) return { kind: 'variable', causeId: variable }
    if (this.layoutDerived(r, key)) return { kind: 'layout', causeId: null }
    return null
  }

  /**
   * The layer whose change of `key` `id` took through its component, following nested instances
   * to the layer that changed it; null when the change is its own.
   */
  instanceCause(id: string, key: string, depth = 0): string | null {
    const memoKey = `${id}\u0000${key}`
    const memo = this.causeMemo.get(memoKey)
    if (memo !== undefined) return memo
    const r = this.branch.node(id)
    const sourceId = r ? stringOf(fieldOf(r, 'componentId')) : null
    let cause: string | null = null
    if (
      r &&
      sourceId &&
      depth < MAX_NESTING &&
      r.type !== 'COMPONENT' &&
      r.type !== 'COMPONENT_SET'
    ) {
      const sb = this.base.node(sourceId)
      const sr = this.branch.node(sourceId)
      const sourceChanged = sb && sr && !encodedEqual(fieldOf(sb, key), fieldOf(sr, key))
      if (sourceChanged && encodedEqual(fieldOf(r, key), fieldOf(sr, key))) {
        cause = this.instanceCause(sourceId, key, depth + 1) ?? sourceId
      }
    }
    this.causeMemo.set(memoKey, cause)
    return cause
  }

  private styleCause(b: SnapshotNode, r: SnapshotNode, key: string): string | null {
    const link = STYLE_LINKS.get(key)
    if (!link) return null
    const styleId = stringOf(fieldOf(r, link.ref))
    if (!styleId || styleId !== stringOf(fieldOf(b, link.ref))) return null
    const nodeId = entryOf(this.branch.snap.styles, styleId)?.nodeId
    const sr = this.branch.node(nodeId)
    const sb = this.base.node(nodeId)
    if (!sr || !sb || encodedEqual(fieldOf(sb, link.from), fieldOf(sr, link.from))) return null
    return sr.id
  }

  private variableCause(b: SnapshotNode, r: SnapshotNode, key: string): string | null {
    const bound = fieldOf(r, 'boundVariables')
    const before = fieldOf(b, 'boundVariables')
    if (bound === undefined || before === undefined) return null
    if (!isEncodedObject(bound) || !isEncodedObject(before)) return null
    for (const [path, variableId] of Object.entries(bound)) {
      if (typeof variableId !== 'string' || path.split('/')[0] !== key) continue
      if (before[path] !== variableId) continue
      const first = this.variableCauses.get(variableId)?.values().next().value
      if (first) return first
    }
    return null
  }

  private materialize(node: SnapshotNode): SceneNode {
    let full = this.materialized.get(node.id)
    if (!full) {
      full = materializeNode(node)
      this.materialized.set(node.id, full)
    }
    return full
  }

  /** Whether layout gives `key` to the layer: its place in a flow, a hug or a fill size. */
  layoutDerived(r: SnapshotNode, key: string): boolean {
    const parent = this.branch.node(r.parentId)
    if (POSITION_KEYS.has(key)) return parent !== undefined && inOrderedFlow(parent, r)
    if (key !== 'width' && key !== 'height') return false
    if (r.type === 'GROUP' || r.type === 'BOOLEAN_OPERATION') return true
    const resize = r.type === 'TEXT' ? fieldOf(r, 'textAutoResize') : null
    if (resize === 'WIDTH_AND_HEIGHT' || (resize === 'HEIGHT' && key === 'height')) return true
    const axis: LayoutSizingAxis = key === 'width' ? 'HORIZONTAL' : 'VERTICAL'
    const sizing = layoutSizingInParent(
      parent ? this.materialize(parent) : undefined,
      this.materialize(r),
      axis
    )
    return sizing !== 'FIXED'
  }
}
