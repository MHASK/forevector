/**
 * Replace fonts, as Figma's Missing fonts dialog does: the faces the file's text is set in that
 * can be found nowhere, how many layers use each, a replacement suggested for each, and the
 * replacing itself, across every page and the file's text styles in one undo step.
 */
import type { Editor } from '@open-pencil/core'
import { DEFAULT_FONT_FAMILY } from '@open-pencil/core/constants'
import {
  collectFontRequirements,
  documentFontStatus,
  fontFallbackEntry,
  fontManager,
  nearestFamilyFace,
  standardFace,
  textFaceName,
  textFontFace,
  type FamilyFace,
  type FontFallbackScript,
  type FontManager
} from '@open-pencil/core/text'
import type {
  CharacterStyleOverride,
  FontVariation,
  SceneGraph,
  SceneNode,
  StyleRun
} from '@open-pencil/scene-graph'
import { faceStyleKey } from '@open-pencil/scene-graph/font-style'
import { findInstanceAncestor } from '@open-pencil/scene-graph/instances'
import { rangeFontStyle, sharedStyleLayers } from '@open-pencil/scene-graph/shared-styles'

/** A face text is set in: its family, the style it loads as, its name, weight, and slant. */
export interface TextFaceUse {
  family: string
  style: string
  name: string
  weight: number
  italic: boolean
}

/** A face that replaces another: its family, its name in that family, its weight and slant. */
export interface FontChoice {
  family: string
  style: string
  weight: number
  italic: boolean
}

export interface MissingFont extends TextFaceUse {
  /** Names the face as the font status does, by family, the style it loads as, and its name. */
  key: string
  /** The layers set in it, the file's text styles aside. */
  layerIds: string[]
  /** The file's text styles set in it. */
  styleIds: string[]
  /** The family the text draws in meanwhile, if any. */
  substituteFamily: string | null
}

/** What can be set in place of a missing face, as the font picker lists it. */
export interface FontCatalog {
  /** Whether the family can be set: installed, bundled, or served by an enabled provider. */
  has(family: string): boolean
  /** The family's faces, or null where they can't be read. */
  faces(family: string): Promise<readonly FamilyFace[] | null>
  /** The browser's, to pick the fallback families of this platform. */
  userAgent?: string
}

/** The step's name in the undo history. */
export const REPLACE_FONTS_LABEL = 'Replace fonts'

/** The optical size axis, which a text keeps when its face changes, as the type panel keeps it. */
const OPTICAL_SIZE = 'opsz'

export function faceUseKey(face: Pick<TextFaceUse, 'family' | 'style' | 'name'>): string {
  return `${face.family}\0${face.style}\0${face.name}`
}

/** The face a text draws in, or the face a range over it with `style` draws in. */
export function textFaceUse(node: SceneNode, style: CharacterStyleOverride = {}): TextFaceUse {
  const face = textFontFace(node, style)
  return {
    family: face.family,
    style: face.style,
    name: textFaceName(node, style),
    weight: face.weight,
    italic: face.italic
  }
}

/** Every page of the file, with the one that keeps its styles out of view. */
export function filePageIds(graph: SceneGraph): string[] {
  return graph.getPages(true).map((page) => page.id)
}

/** The text layers and text styles of the whole file. */
export function fileTexts(graph: SceneGraph): SceneNode[] {
  const texts: SceneNode[] = []
  const stack = filePageIds(graph)
  while (stack.length > 0) {
    const node = graph.getNode(stack.pop() ?? '')
    if (!node) continue
    if (node.type === 'TEXT') texts.push(node)
    for (const childId of node.childIds) stack.push(childId)
  }
  return texts
}

function isTextStyle(node: SceneNode): boolean {
  return node.sharedStyleType === 'TEXT'
}

/**
 * The faces the file's text is set in that load nowhere, by family, each family's lightest
 * first, uprights before italics. Faces still loading are not missing yet.
 */
export function missingFonts(graph: SceneGraph, manager: FontManager = fontManager): MissingFont[] {
  const { issues } = documentFontStatus(graph, filePageIds(graph), manager)
  const fonts = issues.flatMap((issue) => {
    if (issue.loading) return []
    const key = faceUseKey(issue)
    const nodes = issue.nodeIds.flatMap((id) => graph.getNode(id) ?? [])
    const first = nodes.at(0)
    if (!first) return []
    const faces = [
      textFaceUse(first),
      ...first.styleRuns.map((run) => textFaceUse(first, run.style))
    ]
    const face = faces.find((candidate) => faceUseKey(candidate) === key) ?? faces[0]
    return [
      {
        key,
        family: issue.family,
        style: issue.style,
        name: issue.name,
        weight: face.weight,
        italic: face.italic,
        layerIds: nodes.filter((node) => !isTextStyle(node)).map((node) => node.id),
        styleIds: nodes.filter(isTextStyle).map((node) => node.id),
        substituteFamily: issue.substituteFamily
      }
    ]
  })
  return fonts.toSorted(
    (a, b) =>
      a.family.localeCompare(b.family) ||
      a.weight - b.weight ||
      Number(a.italic) - Number(b.italic) ||
      a.name.localeCompare(b.name)
  )
}

/** The writing system every layer set in the face needs a fallback font for, if they share one. */
function sharedScript(graph: SceneGraph, nodeIds: readonly string[]): FontFallbackScript | null {
  let shared: FontFallbackScript[] | null = null
  for (const id of nodeIds) {
    const node = graph.getNode(id)
    if (!node) continue
    const { scripts } = collectFontRequirements([node])
    shared = shared ? shared.filter((script) => scripts.includes(script)) : scripts
    if (shared.length === 0) return null
  }
  return shared?.at(0) ?? null
}

/** The face nearest `weight` and slant in `family`, or the standard one while its faces are unknown. */
export async function faceInFamily(
  catalog: FontCatalog,
  family: string,
  weight: number,
  italic: boolean
): Promise<FontChoice> {
  const faces = await catalog.faces(family)
  const face = (faces?.length ? nearestFamilyFace(faces, weight, italic) : null) ?? {
    ...standardFace(weight, italic)
  }
  return { family, style: face.style, weight: face.weight, italic: face.italic }
}

/**
 * The replacement a missing face is offered first. Text in a writing system that needs its own
 * font (Arabic, Chinese, Japanese, Korean) takes the fallback font this platform draws it in; a
 * family that is there but lacks the face takes its nearest face; otherwise the family the text
 * is drawn in meanwhile, so replacing changes how it looks the least, else the default font.
 */
export async function suggestReplacement(
  graph: SceneGraph,
  missing: MissingFont,
  catalog: FontCatalog
): Promise<FontChoice> {
  const { weight, italic } = missing
  const script = sharedScript(graph, missing.layerIds)
  if (script) {
    const { localFamilies, remoteFamilies } = fontFallbackEntry(script, catalog.userAgent)
    const fallback = [...localFamilies, ...remoteFamilies].find((family) => catalog.has(family))
    if (fallback) return faceInFamily(catalog, fallback, weight, italic)
  }
  if (catalog.has(missing.family)) {
    const own = await faceInFamily(catalog, missing.family, weight, italic)
    if (faceUseKey(choiceFace(own)) !== missing.key) return own
  }
  const family =
    missing.substituteFamily && catalog.has(missing.substituteFamily)
      ? missing.substituteFamily
      : DEFAULT_FONT_FAMILY
  return faceInFamily(catalog, family, weight, italic)
}

/** The face a choice names, keyed as text set in it loads it. */
export function choiceFace(choice: FontChoice): TextFaceUse {
  return {
    family: choice.family,
    style: faceStyleKey({
      fontWeight: choice.weight,
      italic: choice.italic,
      fontStyle: choice.style
    }),
    name: choice.style,
    weight: choice.weight,
    italic: choice.italic
  }
}

/** The face fields a text or range takes to be set in `choice`. */
function faceFields(choice: FontChoice) {
  return {
    fontFamily: choice.family,
    fontWeight: choice.weight,
    italic: choice.italic,
    fontStyle: choice.style
  }
}

/** The axes kept as the face changes: none of the old face's, but an optical size set by hand. */
function keptVariations(variations: readonly FontVariation[], fromSize = false): FontVariation[] {
  return fromSize ? [] : variations.filter(({ axis }) => axis === OPTICAL_SIZE)
}

/** A face as a range names it: `fontStyle` null is the face its weight picks. */
interface RangeFace {
  family: string
  weight: number
  italic: boolean
  fontStyle: string | null
}

/** Whether a range with `style` over `text` draws in `face`. */
function drawsIn(text: SceneNode, style: CharacterStyleOverride, face: RangeFace): boolean {
  const now = textFontFace(text, style)
  return (
    now.family === face.family &&
    now.weight === face.weight &&
    now.italic === face.italic &&
    now.style ===
      faceStyleKey({ fontWeight: face.weight, italic: face.italic, fontStyle: face.fontStyle })
  )
}

/**
 * A range set in `face` over `text`, or the range as it is where the text already gives it that
 * face: it keeps its other styles, and names its face itself only where the text's no longer
 * does. A face it takes in place of a missing one drops the missing face's axes.
 */
function rangeInFace(
  text: SceneNode,
  run: StyleRun,
  face: RangeFace,
  replacing: boolean
): StyleRun {
  if (drawsIn(text, run.style, face)) return run
  const style: CharacterStyleOverride = {
    ...run.style,
    fontFamily: face.family,
    fontWeight: face.weight,
    italic: face.italic,
    fontStyle: face.fontStyle
  }
  if (replacing && run.style.fontVariations?.length) {
    style.fontVariations = keptVariations(run.style.fontVariations)
  }
  return { ...run, style }
}

/**
 * What a text changes to be set in the replacements: its own face where that is replaced, and
 * the face of each range that is replaced or that took the text's face it no longer has. Its
 * other styles stay, and so does its text style where that style is replaced alike: `styleFaces`
 * holds the face of each of the file's text styles, by the ID texts link it by, before replacing.
 * Null where nothing it is set in is replaced.
 */
export function replacementChanges(
  node: SceneNode,
  replacements: ReadonlyMap<string, FontChoice>,
  styleFaces: ReadonlyMap<string, string> = new Map()
): Partial<SceneNode> | null {
  const changes: Partial<SceneNode> = {}
  const own = replacements.get(faceUseKey(textFaceUse(node)))
  if (own) {
    Object.assign(changes, faceFields(own))
    if (node.fontVariations.length > 0) {
      const kept = keptVariations(node.fontVariations, node.opticalSizeFromFontSize)
      if (kept.length !== node.fontVariations.length) changes.fontVariations = kept
    }
    // A text style set in the same face is replaced alike, so the text keeps using it.
    const styleFace = node.textStyleId ? styleFaces.get(node.textStyleId) : undefined
    if (styleFace !== undefined && replacements.get(styleFace) === own) {
      changes.textStyleId = node.textStyleId
    }
  }
  const text: SceneNode = { ...node, ...changes }
  const styleRuns = node.styleRuns.map((run) => {
    const before = textFaceUse(node, run.style)
    const choice = replacements.get(faceUseKey(before))
    // A range out of the replacements keeps the face it had, by the same fields.
    const face = choice
      ? { ...choice, fontStyle: choice.style }
      : { ...before, fontStyle: rangeFontStyle(node, run.style) }
    return rangeInFace(text, run, face, choice !== undefined)
  })
  if (styleRuns.some((run, index) => run !== node.styleRuns[index])) changes.styleRuns = styleRuns
  return Object.keys(changes).length > 0 ? changes : null
}

type ReplaceFontsEditor = Pick<
  Editor,
  'graph' | 'undo' | 'updateNodeWithUndo' | 'flushComponentSync'
>

function replaceIn(
  editor: ReplaceFontsEditor,
  nodes: readonly SceneNode[],
  replacements: ReadonlyMap<string, FontChoice>,
  styleFaces: ReadonlyMap<string, string>
): number {
  let replaced = 0
  for (const node of nodes) {
    const changes = replacementChanges(node, replacements, styleFaces)
    if (!changes) continue
    editor.updateNodeWithUndo(node.id, changes, REPLACE_FONTS_LABEL)
    replaced++
  }
  return replaced
}

/**
 * Sets every text and text style of the file in the replacements of the faces it uses, in one
 * undo step, and returns how many it changed. The faces should be loaded first, so each text is
 * laid out once, in its new face. Instances take their main components' new faces as they sync;
 * a text an instance sets in a face of its own is replaced in the instance after.
 */
export function replaceFonts(
  editor: ReplaceFontsEditor,
  replacements: ReadonlyMap<string, FontChoice>
): number {
  if (replacements.size === 0) return 0
  return editor.undo.runBatch(REPLACE_FONTS_LABEL, () => {
    const graph = editor.graph
    // The face each text style is set in before any is replaced, by the ID texts link it by.
    const styleFaces = new Map(
      [...sharedStyleLayers(graph)].map(([id, style]) => [id, faceUseKey(textFaceUse(style))])
    )
    const inInstance = (node: SceneNode) => findInstanceAncestor(graph, node.id) !== undefined
    const outside = fileTexts(graph).filter((node) => !inInstance(node))
    let replaced = replaceIn(editor, outside, replacements, styleFaces)
    editor.flushComponentSync()
    replaced += replaceIn(editor, fileTexts(graph).filter(inInstance), replacements, styleFaces)
    return replaced
  })
}
