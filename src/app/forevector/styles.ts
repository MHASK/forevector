/**
 * The open file's local styles grouped as Figma UI3 lists them in the right panel with nothing
 * selected: by kind (Text, Color, Effect, Layout guide styles), then by the folder their names
 * give them ("Brand/Primary" sits in "Brand"), each style with what its row shows.
 */
import { groupBy } from 'es-toolkit'

import type { SceneNode, SharedStyleKind, TextLength } from '@open-pencil/scene-graph'
import { colorToCSS } from '@open-pencil/scene-graph/color'
import { getSharedStyles } from '@open-pencil/scene-graph/shared-styles'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'

import { useEditorStore } from '@/app/editor/active-store'

/** The kinds of style Figma lists, in its order; strokes share the color styles. */
export const LISTED_STYLE_KINDS = [
  'text',
  'fill',
  'effect',
  'grid'
] as const satisfies readonly SharedStyleKind[]
export type ListedStyleKind = (typeof LISTED_STYLE_KINDS)[number]

export interface LocalStyleRow {
  id: string
  /** The name after its folder. */
  leaf: string
  /** A color style's first visible paint as CSS. */
  swatch: string | null
  /** A text style's size and line height, as Figma appends them ("32/40"). */
  metrics: string | null
}

export interface LocalStyleGroup {
  kind: ListedStyleKind
  /** Folders in the order their first style comes; the unnamed one holds styles at the top. */
  folders: { name: string; rows: LocalStyleRow[] }[]
}

function length(value: TextLength | null): string {
  if (!value) return 'Auto'
  return value.unit === 'PERCENT' ? `${Math.round(value.value)}%` : String(Math.round(value.value))
}

function swatchOf(node: SceneNode | undefined): string | null {
  const paint = node?.fills.find((fill) => fill.visible)
  if (!paint) return null
  const color = paint.type === 'SOLID' ? paint.color : (paint.gradientStops?.[0]?.color ?? null)
  return color ? colorToCSS({ ...color, a: color.a * paint.opacity }) : null
}

/** The active document's local styles, kinds without any left out. */
export function useLocalStyles() {
  const store = useEditorStore()
  return useSceneComputed<LocalStyleGroup[]>(() => {
    void store.state.sceneVersion
    return LISTED_STYLE_KINDS.map((kind) => {
      const entries = getSharedStyles(store.graph, kind).map((style) => {
        const node = store.graph.getNode(style.nodeId)
        const cut = style.name.lastIndexOf('/')
        const row: LocalStyleRow = {
          id: style.id,
          leaf: (cut > 0 ? style.name.slice(cut + 1) : style.name).trim(),
          swatch: kind === 'fill' ? swatchOf(node) : null,
          metrics:
            kind === 'text' && node
              ? `${Math.round(node.fontSize)}/${length(node.lineHeight)}`
              : null
        }
        return { folder: cut > 0 ? style.name.slice(0, cut).trim() : '', row }
      })
      const folders = Object.entries(groupBy(entries, (entry) => entry.folder)).map(
        ([name, rows]) => ({ name, rows: rows.map((entry) => entry.row) })
      )
      return { kind, folders }
    }).filter((group) => group.folders.length > 0)
  })
}
