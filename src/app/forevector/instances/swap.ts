/**
 * Forevector: the choices of Figma's Swap instance menu, which opens from an instance's name in
 * the Design panel. It lists this file's components by page, the instance's own page first, then
 * each enabled library's, and swaps the instance in one undo step, keeping overrides on layers
 * whose names match.
 */
import { useLocalStorage } from '@vueuse/core'

import type { SceneNode } from '@open-pencil/scene-graph'
import { canCreateInstance, instanceMainComponent } from '@open-pencil/scene-graph/instances'

import type { EditorStore } from '@/app/editor/session/create'
import type { EnabledLibraryAsset, LibraryService } from '@/app/libraries'

/** Figma's grid of previews or its list of names, kept between uses. */
export const swapPickerView = useLocalStorage<'grid' | 'list'>(
  'forevector:instance-swap-view',
  'grid'
)

const LIBRARY_PREFIX = 'library:'

export interface SwapChoice {
  value: string
  label: string
  description?: string
  group: string
  disabled?: boolean
  /** The component whose layers draw the preview, for this file's components. */
  nodeId?: string
  /** A library component's published preview. */
  png?: Uint8Array
}

function pageOf(editor: EditorStore, node: SceneNode): SceneNode | undefined {
  return editor.graph.closest(node.id, (ancestor) => ancestor.type === 'CANVAS')
}

/** This file's components and component sets, a set standing for its variants. */
function localComponents(editor: EditorStore): SceneNode[] {
  const found: SceneNode[] = []
  for (const node of editor.graph.nodes.values()) {
    if (node.type !== 'COMPONENT' && node.type !== 'COMPONENT_SET') continue
    if (node.librarySource?.readOnly) continue
    const parent = node.parentId ? editor.graph.getNode(node.parentId) : undefined
    if (node.type === 'COMPONENT' && parent?.type === 'COMPONENT_SET') continue
    found.push(node)
  }
  return found
}

/**
 * The instance's main component as the menu lists it: its set for a variant. A nested copy's
 * `componentId` names its component's layer, so this follows it to the main component.
 */
export function swapListing(editor: EditorStore, instance: SceneNode): string | null {
  const component = instanceMainComponent(editor.graph, instance)
  if (!component) return null
  const parent = component.parentId ? editor.graph.getNode(component.parentId) : undefined
  return parent?.type === 'COMPONENT_SET' ? parent.id : component.id
}

/**
 * The menu's choices for `instance`: this file's components grouped by page, the instance's main
 * component's page first, then each library's. A choice that would put a component inside itself
 * is disabled.
 */
export function swapChoices(
  editor: EditorStore,
  instance: SceneNode,
  libraries: readonly EnabledLibraryAsset[]
): SwapChoice[] {
  const main = instanceMainComponent(editor.graph, instance)
  const firstPageId = main ? pageOf(editor, main)?.id : undefined
  const local = localComponents(editor).map((node) => {
    const page = pageOf(editor, node)
    const shown =
      node.type === 'COMPONENT_SET' ? editor.getDefaultVariantForComponentSet(node.id) : node
    return {
      pageFirst: page?.id === firstPageId ? 0 : 1,
      choice: {
        value: node.id,
        label: node.name,
        description: node.symbolDescription || undefined,
        group: page?.name ?? '',
        nodeId: shown?.id ?? node.id,
        disabled:
          !shown ||
          (!!instance.parentId && !canCreateInstance(editor.graph, shown.id, instance.parentId))
      } satisfies SwapChoice
    }
  })
  local.sort(
    (a, b) =>
      a.pageFirst - b.pageFirst ||
      a.choice.group.localeCompare(b.choice.group) ||
      a.choice.label.localeCompare(b.choice.label)
  )
  const remote = libraries.map(({ libraryId, libraryName, revisionId, asset }) => ({
    value: `${LIBRARY_PREFIX}${JSON.stringify([libraryId, revisionId, asset.key])}`,
    label: asset.name,
    description: asset.description || undefined,
    group: libraryName,
    png: asset.thumbnail ?? undefined
  }))
  return [...local.map((entry) => entry.choice), ...remote]
}

/**
 * Swaps the instances to a choice, a library's component brought into the file first (which is
 * not an undo step of its own, as inserting one is not). Returns whether anything swapped.
 */
export async function swapToChoice(
  editor: EditorStore,
  libraries: LibraryService,
  instanceIds: readonly string[],
  value: string
): Promise<boolean> {
  if (!value.startsWith(LIBRARY_PREFIX)) return editor.swapInstances(instanceIds, value)
  const parsed: unknown = JSON.parse(value.slice(LIBRARY_PREFIX.length))
  if (!Array.isArray(parsed)) return false
  const [libraryId, revisionId, assetKey] = parsed.map(String)
  if (!libraryId || !revisionId || !assetKey) return false
  const { componentId } = await libraries.materialize(editor, libraryId, revisionId, assetKey)
  return editor.swapInstances(instanceIds, componentId)
}
