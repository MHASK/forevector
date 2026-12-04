/**
 * Text › Adjust and Text › Alignment, as Figma and Paper have them: font size, weight, line
 * height and letter spacing a step up or down, the horizontal alignment, and strikethrough, on
 * every selected text layer in one undo step. The steps are pure so they can be tested; the
 * commands read the selection when they run.
 */
import { fontManager, type FamilyFace } from '@open-pencil/core/text'
import type { SceneNode, TextLength } from '@open-pencil/scene-graph'
import { faceLoadKey } from '@open-pencil/scene-graph/font-style'

import type { EditorStore } from '@/app/editor/active-store'
import { loadFont } from '@/app/editor/fonts'

import type { AdjustDirection, TextAdjustKind, TextAlignChoice } from './keys'

/** The smallest font size a step leaves. */
const MIN_FONT_SIZE = 1
/** The standard weights, Thin to Black, which a family whose faces are unknown offers. */
const STANDARD_WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900] as const
/** A step of letter spacing in each unit; a pixel step is half a pixel, so small text keeps up. */
const LETTER_SPACING_STEP: Record<TextLength['unit'], number> = { PERCENT: 1, PIXELS: 0.5 }
/** Automatic line height, as a step reads it: the font size times this, in pixels. */
const AUTO_LINE_HEIGHT = 1.2

function round(value: number): number {
  return Math.round(value * 100) / 100
}

export function steppedFontSize(size: number, direction: AdjustDirection): number {
  return Math.max(MIN_FONT_SIZE, round(size + direction))
}

/**
 * The next weight the family has in the text's slant, lighter or heavier, or the same weight when
 * there is none past it. A family whose faces are unknown steps through the standard weights.
 */
export function steppedFontWeight(
  weight: number,
  italic: boolean,
  direction: AdjustDirection,
  faces: readonly FamilyFace[] | null | undefined
): number {
  const sameSlant = faces?.filter((face) => face.italic === italic).map((face) => face.weight)
  const weights = [...new Set(sameSlant?.length ? sameSlant : STANDARD_WEIGHTS)].toSorted(
    (a, b) => a - b
  )
  const next =
    direction > 0
      ? weights.find((each) => each > weight)
      : weights.findLast((each) => each < weight)
  return next ?? weight
}

/** One step of line height in its unit; automatic starts from the font size times 1.2. */
export function steppedLineHeight(
  lineHeight: TextLength | null,
  fontSize: number,
  direction: AdjustDirection
): TextLength {
  const current = lineHeight ?? { value: Math.round(fontSize * AUTO_LINE_HEIGHT), unit: 'PIXELS' }
  return { unit: current.unit, value: Math.max(0, round(current.value + direction)) }
}

export function steppedLetterSpacing(
  letterSpacing: TextLength,
  direction: AdjustDirection
): TextLength {
  const step = LETTER_SPACING_STEP[letterSpacing.unit]
  return { unit: letterSpacing.unit, value: round(letterSpacing.value + direction * step) }
}

/** Strikethrough unless every layer already has it, as Figma's toggle does for a mix. */
export function toggledStrikethrough(nodes: readonly Pick<SceneNode, 'textDecoration'>[]) {
  return nodes.every((node) => node.textDecoration === 'STRIKETHROUGH') ? 'NONE' : 'STRIKETHROUGH'
}

function selectedTextNodes(store: EditorStore): SceneNode[] {
  return [...store.state.selectedIds].flatMap((id) => {
    const node = store.graph.getNode(id)
    return node?.type === 'TEXT' ? [node] : []
  })
}

/** Whether a text adjust has something to act on, so menus can offer it only then. */
export function hasSelectedText(store: EditorStore): boolean {
  return selectedTextNodes(store).length > 0
}

function updateEach(
  store: EditorStore,
  label: string,
  nodes: readonly SceneNode[],
  changes: (node: SceneNode) => Partial<SceneNode>
) {
  if (nodes.length === 0) return
  store.undo.runBatch(label, () => {
    for (const node of nodes) {
      store.updateNodeWithUndo(node.id, store.layerChanges(node.id, changes(node)), label)
    }
  })
  store.requestRender()
}

const ADJUST_LABELS: Record<TextAdjustKind, string> = {
  fontSize: 'Change font size',
  fontWeight: 'Change font weight',
  lineHeight: 'Change line height',
  letterSpacing: 'Change letter spacing'
}

/** One step of `kind` on every selected text layer; a weight waits for its face to load. */
export async function adjustSelectedText(
  store: EditorStore,
  kind: TextAdjustKind,
  direction: AdjustDirection
): Promise<void> {
  const nodes = selectedTextNodes(store)
  if (nodes.length === 0) return
  const label = ADJUST_LABELS[kind]
  switch (kind) {
    case 'fontSize':
      updateEach(store, label, nodes, (node) => ({
        fontSize: steppedFontSize(node.fontSize, direction)
      }))
      return
    case 'lineHeight':
      updateEach(store, label, nodes, (node) => ({
        lineHeight: steppedLineHeight(node.lineHeight, node.fontSize, direction)
      }))
      return
    case 'letterSpacing':
      updateEach(store, label, nodes, (node) => ({
        letterSpacing: steppedLetterSpacing(node.letterSpacing, direction)
      }))
      return
    case 'fontWeight': {
      const weights = await Promise.all(
        nodes.map(async (node) => {
          const faces = await fontManager.familyFaces(node.fontFamily)
          const weight = steppedFontWeight(node.fontWeight, node.italic, direction, faces)
          if (weight !== node.fontWeight) {
            await loadFont(node.fontFamily, faceLoadKey(weight, node.italic))
          }
          return weight
        })
      )
      const byId = new Map(nodes.map((node, index) => [node.id, weights[index]]))
      const live = nodes.filter((node) => {
        const weight = byId.get(node.id)
        return store.graph.getNode(node.id) && weight !== undefined && weight !== node.fontWeight
      })
      // A weight names its face; the face's own name would keep the old one.
      updateEach(store, label, live, (node) => ({
        fontWeight: byId.get(node.id) ?? node.fontWeight,
        fontStyle: null
      }))
      return
    }
    default: {
      const exhaustive: never = kind
      return exhaustive
    }
  }
}

export function alignSelectedText(store: EditorStore, align: TextAlignChoice): void {
  updateEach(store, 'Change text alignment', selectedTextNodes(store), () => ({
    textAlignHorizontal: align
  }))
}

export function toggleSelectedTextStrikethrough(store: EditorStore): void {
  const nodes = selectedTextNodes(store)
  const textDecoration = toggledStrikethrough(nodes)
  updateEach(store, 'Format text', nodes, () => ({ textDecoration }))
}
