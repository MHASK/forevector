/**
 * The open file's local styles grouped as Figma UI3 lists them in the right panel with nothing
 * selected: by kind (Text, Color, Effect, Layout guide styles), then by the folder their names
 * give them ("Brand/Primary" sits in "Brand"), each style with what its row shows. Styles keep the
 * order the list gives them, which dragging a row changes.
 */
import { groupBy } from 'es-toolkit'

import type { SceneNode, SharedStyleKind, TextLength } from '@open-pencil/scene-graph'
import { colorToCSS } from '@open-pencil/scene-graph/color'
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
  /** Its full name, folders first. */
  name: string
  /** The folders before its name ("Brand" for "Brand/Primary"), empty at the top. */
  folder: string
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

/** A color style's first visible paint as CSS, or a gradient's first stop. */
export function styleSwatch(node: SceneNode | undefined): string | null {
  const paint = node?.fills.find((fill) => fill.visible)
  if (!paint) return null
  const color = paint.type === 'SOLID' ? paint.color : (paint.gradientStops?.[0]?.color ?? null)
  return color ? colorToCSS({ ...color, a: color.a * paint.opacity }) : null
}

/** A style name's folders and the name after them. */
export function splitStyleName(name: string): { folder: string; leaf: string } {
  const cut = name.lastIndexOf('/')
  return cut > 0
    ? { folder: name.slice(0, cut).trim(), leaf: name.slice(cut + 1).trim() }
    : { folder: '', leaf: name.trim() }
}

/** The active document's local styles, kinds without any left out. */
export function useLocalStyles() {
  const store = useEditorStore()
  return useSceneComputed<LocalStyleGroup[]>(() => {
    void store.state.sceneVersion
    return LISTED_STYLE_KINDS.map((kind) => {
      const entries = store.listSharedStyles(kind).map((style): LocalStyleRow => {
        const node = store.graph.getNode(style.nodeId)
        return {
          id: style.id,
          name: style.name,
          ...splitStyleName(style.name),
          swatch: kind === 'fill' ? styleSwatch(node) : null,
          metrics:
            kind === 'text' && node
              ? `${Math.round(node.fontSize)}/${length(node.lineHeight)}`
              : null
        }
      })
      const folders = Object.entries(groupBy(entries, (entry) => entry.folder)).map(
        ([name, rows]) => ({ name, rows })
      )
      return { kind, folders }
    }).filter((group) => group.folders.length > 0)
  })
}
