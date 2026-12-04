/**
 * Forevector: making and managing local styles from the panel, as Figma does: create one from a
 * layer's value and apply it at once, edit its name, description and value with every layer that
 * uses it following, duplicate, regroup, reorder and delete it, and select what uses it. Each is
 * one undo step recorded through `recordEdit`, so collaboration, saving and versions see a style
 * change as they see any other. What uses a style is updated as the plugin API's styles do it
 * (`figma-api/styles/apply.ts`), so the panel, agents and scripts agree.
 */
import { isEqual } from 'es-toolkit'

import type { SceneNode, SharedStyleKind } from '@open-pencil/scene-graph'
import { createDefaultSourceMetadata } from '@open-pencil/scene-graph/node-defaults'
import {
  FACE_KEYS,
  internalCanvas,
  isTextStyleField,
  newSharedStyleId,
  SHARED_STYLE_FIELDS,
  sharedStyleTypeForKind
} from '@open-pencil/scene-graph/shared-styles'

import { groupFitOptions } from '#core/canvas/boolean'
import { recordEdit } from '#core/editor/history/edit'
import type { EditorContext } from '#core/editor/types'
import { applyLayerChanges } from '#core/figma-api/accessors/utils'
import {
  bindStyleVariables,
  releaseUsers,
  restyleUsers,
  styleChanges,
  type LayerUpdate
} from '#core/figma-api/styles/apply'

import {
  findSharedStyleNode,
  localSharedStyles,
  normalizeStyleName,
  sharedStyleNodesInOrder,
  sharedStyleUsers
} from './order'
import { defaultStyleValues, styleValuesFrom, type SharedStyleValues } from './values'

export type { LocalSharedStyle } from './order'
export type { SharedStyleValues } from './values'

/** What a change to a style may set: its name, description, and the values it gives. */
export type SharedStyleChanges = SharedStyleValues & { name?: string; description?: string }

export interface CreateSharedStyleOptions {
  /** Its full name, folders first ("Brand/Primary"). */
  name: string
  description?: string
  /** The layer whose current value the style takes; without one, Figma's default for its kind. */
  from?: string
  /** Layers that take the new style at once, as Figma's "Create style" gives it the selection. */
  applyTo?: readonly string[]
}

/** Where a style goes in the list: before `before`, or after its kind's last style for null. */
export interface SharedStylePlace {
  before: string | null
  /** A new full name, for a style that moves into another folder as it moves. */
  name?: string
}

const TEXT_FIELDS: ReadonlySet<string> = new Set(SHARED_STYLE_FIELDS.text)
const FACE_FIELDS: ReadonlySet<string> = new Set([...FACE_KEYS, 'fontStyle'])
const VALUE_FIELDS: ReadonlySet<string> = new Set([
  'fills',
  'effects',
  'layoutGrids',
  ...TEXT_FIELDS
])

/** A text's size and lines follow its style's text fields, so its layout runs again. */
function changesLayout(changes: Partial<SceneNode>): boolean {
  return Object.keys(changes).some((key) => TEXT_FIELDS.has(key) || key === 'styleRuns')
}

/**
 * The bindings of `style` a change replaces: a paint or effect whose value changes lets go of the
 * variables it used, every one of them when the list grows or shrinks; a text field set by hand
 * lets go of its variable, and a new face of both the face's.
 */
function replacedBindings(style: SceneNode, changes: Partial<SceneNode>): string[] {
  const replaced: string[] = []
  for (const key of ['fills', 'effects'] as const) {
    const next = changes[key]
    if (!next) continue
    const previous: readonly unknown[] = style[key]
    for (const path of Object.keys(style.boundVariables)) {
      const [list, at] = path.split('/')
      if (list !== key) continue
      const index = Number(at)
      if (next.length !== previous.length || !isEqual(next[index], previous[index]))
        replaced.push(path)
    }
  }
  const facing = Object.keys(changes).some(
    (key) =>
      FACE_FIELDS.has(key) &&
      !isEqual(changes[key as keyof SceneNode], style[key as keyof SceneNode])
  )
  for (const path of Object.keys(style.boundVariables)) {
    if (!isTextStyleField(path)) continue
    const key = path as keyof SceneNode
    if (key in changes && !isEqual(changes[key], style[key])) replaced.push(path)
    else if (facing && FACE_FIELDS.has(path)) replaced.push(path)
  }
  return replaced
}

export function createSharedStyleActions(ctx: EditorContext) {
  /** A layer that uses a style takes its values as the plugin API's setters give them. */
  const updateLayer: LayerUpdate = (node, changes, inInstance) => {
    applyLayerChanges(
      ctx.graph,
      node.id,
      changes,
      groupFitOptions(ctx.getRenderer(), ctx.graph),
      !inInstance
    )
    if (changesLayout(changes)) ctx.runLayoutForNode(node.id)
  }

  /** Gives `nodeId` the style, a person's own choice, so inside an instance it is an override. */
  function applyStyle(nodeId: string, kind: SharedStyleKind, styleId: string) {
    const graph = ctx.graph
    const node = graph.getNode(nodeId)
    if (node?.sharedStyleType !== null) return
    const changes = styleChanges(graph, node, kind, styleId)
    if (!changes) return
    updateLayer(node, changes, false)
    const updated = graph.getNode(nodeId)
    if (updated) bindStyleVariables(graph, updated, kind, styleId)
  }

  /**
   * Makes a style of `kind` from a layer's current value, or Figma's default, at the end of the
   * list, and applies it to `applyTo`; one undo step. Returns the new style's ID, or null for an
   * empty name.
   */
  function createSharedStyle(kind: SharedStyleKind, options: CreateSharedStyleOptions) {
    const name = normalizeStyleName(options.name)
    if (!name) return null
    return recordEdit(ctx, { label: 'Create style', restoresSelection: true }, () => {
      const graph = ctx.graph
      const source = options.from ? graph.getNode(options.from) : undefined
      const values = source ? styleValuesFrom(source, kind) : defaultStyleValues(kind)
      const type = sharedStyleTypeForKind(kind)
      const id = newSharedStyleId()
      graph.createNode(type === 'TEXT' ? 'TEXT' : 'RECTANGLE', internalCanvas(graph).id, {
        name,
        symbolDescription: options.description?.trim() ?? '',
        sharedStyleType: type,
        internalOnly: true,
        // A text style starts as Figma's does, at 12px; the others start empty.
        ...(type === 'TEXT' ? { fontSize: 12 } : { fills: [] }),
        effects: [],
        layoutGrids: [],
        ...values,
        source: { ...createDefaultSourceMetadata(), id }
      })
      for (const nodeId of options.applyTo ?? []) applyStyle(nodeId, kind, id)
      return id
    })
  }

  /**
   * Changes a style's name, description or values; every layer and text range that uses it
   * follows, in the same undo step, which joins a batch open around it, as a picker drag holds.
   */
  function updateSharedStyle(styleId: string, changes: SharedStyleChanges, label = 'Edit style') {
    recordEdit(ctx, { label, restoresSelection: true }, () => {
      const graph = ctx.graph
      const style = findSharedStyleNode(graph, styleId)
      if (!style) return
      const { name, description, ...values } = changes
      const patch: Partial<SceneNode> = { ...structuredClone(values) }
      if (name !== undefined) patch.name = normalizeStyleName(name) || style.name
      if (description !== undefined) patch.symbolDescription = description
      const replaced = replacedBindings(style, patch)
      graph.updateNode(style.id, patch)
      for (const path of replaced) graph.unbindVariable(style.id, path)
      const restyled = Object.keys(values).some((key) => VALUE_FIELDS.has(key))
      const updated = graph.getNode(style.id)
      if (restyled && updated) restyleUsers(graph, updated, updateLayer)
    })
  }

  /** Renames styles together, as moving them into a folder or renaming one does; one step. */
  function renameSharedStyles(
    renames: readonly { id: string; name: string }[],
    label = 'Rename style'
  ) {
    recordEdit(ctx, { label, restoresSelection: true }, () => {
      for (const { id, name } of renames) {
        const style = findSharedStyleNode(ctx.graph, id)
        const next = normalizeStyleName(name)
        if (style && next && next !== style.name) ctx.graph.updateNode(style.id, { name: next })
      }
    })
  }

  /** Deletes styles; what used them keeps their values, detached, as in Figma. One undo step. */
  function deleteSharedStyles(styleIds: readonly string[]) {
    recordEdit(
      ctx,
      { label: styleIds.length > 1 ? 'Delete styles' : 'Delete style', restoresSelection: true },
      () => {
        for (const id of styleIds) {
          const style = findSharedStyleNode(ctx.graph, id)
          if (!style) continue
          releaseUsers(ctx.graph, style, updateLayer)
          ctx.graph.deleteNode(style.id)
        }
      }
    )
  }

  /** A copy of a style named `name`, right after it in the list; returns the copy's ID. */
  function duplicateSharedStyle(styleId: string, name: string) {
    return recordEdit(ctx, { label: 'Duplicate style', restoresSelection: true }, () => {
      const graph = ctx.graph
      const style = findSharedStyleNode(graph, styleId)
      const parentId = style?.parentId
      if (!style || !parentId) return null
      const id = newSharedStyleId()
      const copy = graph.cloneTree(style.id, parentId, {
        name: normalizeStyleName(name) || style.name,
        source: { ...createDefaultSourceMetadata(), id }
      })
      if (!copy) return null
      const index = graph.getNode(parentId)?.childIds.indexOf(style.id) ?? -1
      graph.insertChildAt(copy.id, parentId, index + 1)
      return id
    })
  }

  /**
   * Moves a style in the list, and into another folder with `place.name`, as a drag in the Local
   * styles list does; one undo step.
   */
  function moveSharedStyle(styleId: string, place: SharedStylePlace) {
    recordEdit(ctx, { label: 'Move style', restoresSelection: true }, () => {
      const graph = ctx.graph
      const style = findSharedStyleNode(graph, styleId)
      if (!style?.parentId) return
      const name = place.name === undefined ? '' : normalizeStyleName(place.name)
      if (name && name !== style.name) graph.updateNode(style.id, { name })
      const before = place.before ? findSharedStyleNode(graph, place.before) : undefined
      const parentId = before?.parentId ?? style.parentId
      const siblings = (graph.getNode(parentId)?.childIds ?? []).filter((id) => id !== style.id)
      let index = before ? siblings.indexOf(before.id) : -1
      if (index === -1) {
        // After the last style of its kind, where a new one goes.
        const kin = sharedStyleNodesInOrder(graph).filter(
          (node) =>
            node.id !== style.id &&
            node.parentId === parentId &&
            node.sharedStyleType === style.sharedStyleType
        )
        const last = kin.at(-1)
        index = last ? siblings.indexOf(last.id) + 1 : siblings.length
      }
      graph.insertChildAt(style.id, parentId, index)
    })
  }

  /**
   * Selects the layers on the page shown that use the style, as Figma's "Select all with this
   * style"; returns how many it selected.
   */
  function selectSharedStyleUsers(styleId: string): number {
    const pageId = ctx.state.currentPageId
    const ids = sharedStyleUsers(ctx.graph, styleId)
      .filter((node) => ctx.graph.pageOf(node.id) === pageId)
      .map((node) => node.id)
    if (ids.length > 0) ctx.setSelectedIds(new Set(ids))
    return ids.length
  }

  /** The pages, in order, holding layers that use the style, with how many each holds. */
  function sharedStyleUserPages(styleId: string): { pageId: string; count: number }[] {
    const counts = new Map<string, number>()
    for (const node of sharedStyleUsers(ctx.graph, styleId)) {
      const pageId = ctx.graph.pageOf(node.id)
      if (pageId) counts.set(pageId, (counts.get(pageId) ?? 0) + 1)
    }
    return ctx.graph
      .getPages()
      .filter((page) => counts.has(page.id))
      .map((page) => ({ pageId: page.id, count: counts.get(page.id) ?? 0 }))
  }

  return {
    createSharedStyle,
    updateSharedStyle,
    renameSharedStyles,
    deleteSharedStyles,
    duplicateSharedStyle,
    moveSharedStyle,
    selectSharedStyleUsers,
    sharedStyleUserPages,
    /** The document's local styles of `kind`, or of every kind, in list order. */
    listSharedStyles: (kind?: SharedStyleKind) => localSharedStyles(ctx.graph, kind)
  }
}
