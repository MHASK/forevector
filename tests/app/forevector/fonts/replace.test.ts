import { describe, expect, test } from 'bun:test'

import { createEditor } from '@open-pencil/core'
import { FontManager, type FamilyFace, type FontLoadedSource } from '@open-pencil/core/text'
import type { SceneNode, StyleRun } from '@open-pencil/scene-graph'
import { createDefaultSourceMetadata } from '@open-pencil/scene-graph/node-defaults'
import { internalCanvas } from '@open-pencil/scene-graph/shared-styles'

import {
  missingFonts,
  replaceFonts,
  suggestReplacement,
  type FontCatalog,
  type FontChoice,
  type MissingFont
} from '@/app/forevector/fonts/replace'

const RED = { r: 1, g: 0, b: 0, a: 1 }
const red = [{ type: 'SOLID' as const, color: RED, opacity: 1, visible: true }]

const AVAILABLE = new Set(['Inter', 'Roboto', 'Noto Naskh Arabic'])

/**
 * Fonts as a machine with Inter and Roboto has them, and no Proxima Nova: its faces load from
 * the families given, and `familiesWithoutFaces` load, but without the faces text asks for.
 */
class TestFonts extends FontManager {
  constructor(
    private readonly families: ReadonlySet<string>,
    private readonly familiesWithoutFaces: ReadonlySet<string> = new Set()
  ) {
    super()
  }

  override isFaceDeferred(): boolean {
    return false
  }

  override loadedFontSource(family: string): FontLoadedSource | null {
    return this.families.has(family) ? 'local' : null
  }

  override unavailableReason(): null {
    return null
  }

  override isLoaded(family: string): boolean {
    return this.families.has(family) || this.familiesWithoutFaces.has(family)
  }
}
const fonts = new TestFonts(AVAILABLE)

const FACES: Partial<Record<string, FamilyFace[]>> = {
  Inter: [
    { weight: 400, italic: false, style: 'Regular' },
    { weight: 600, italic: false, style: 'Semi Bold' },
    { weight: 700, italic: false, style: 'Bold' }
  ],
  Roboto: [{ weight: 400, italic: false, style: 'Regular' }],
  'Noto Naskh Arabic': [{ weight: 400, italic: false, style: 'Regular' }]
}
const catalog: FontCatalog = {
  has: (family) => AVAILABLE.has(family),
  faces: async (family) => FACES[family] ?? null,
  userAgent: 'Macintosh'
}

const INTER_REGULAR: FontChoice = { family: 'Inter', style: 'Regular', weight: 400, italic: false }
const INTER_BOLD: FontChoice = { family: 'Inter', style: 'Bold', weight: 700, italic: false }

function run(start: number, length: number, style: StyleRun['style']): StyleRun {
  return { start, length, style }
}

function setup() {
  const editor = createEditor()
  const graph = editor.graph
  const pageId = graph.getPages()[0].id
  const page2 = graph.createNode('CANVAS', graph.rootId, { name: 'Page 2' }).id
  const text = (parentId: string, fields: Partial<SceneNode>) =>
    graph.createNode('TEXT', parentId, {
      text: 'Hello world',
      fontFamily: 'Proxima Nova',
      fontWeight: 400,
      fontSize: 16,
      ...fields
    })
  return { editor, graph, pageId, page2, text }
}

function byFamily(list: MissingFont[]) {
  return Object.fromEntries(list.map((font) => [`${font.family} ${font.name}`, font]))
}

describe('Missing fonts', () => {
  test('lists each missing face of the whole file with the layers and styles set in it', () => {
    const { graph, pageId, page2, text } = setup()
    const heading = text(pageId, {
      styleRuns: [run(0, 5, { fontWeight: 700, fills: red })]
    })
    const other = text(page2, {})
    text(pageId, { fontFamily: 'Inter' })
    const style = graph.createNode('TEXT', internalCanvas(graph).id, {
      sharedStyleType: 'TEXT',
      fontFamily: 'Proxima Nova',
      fontWeight: 400
    })

    const missing = byFamily(missingFonts(graph, fonts))

    expect(Object.keys(missing).sort()).toEqual(['Proxima Nova Bold', 'Proxima Nova Regular'])
    expect(missing['Proxima Nova Regular'].layerIds.sort()).toEqual([heading.id, other.id].sort())
    expect(missing['Proxima Nova Regular'].styleIds).toEqual([style.id])
    expect(missing['Proxima Nova Bold']).toMatchObject({
      weight: 700,
      italic: false,
      layerIds: [heading.id],
      styleIds: []
    })
  })
})

describe('Replace fonts', () => {
  test('replaces every page’s text in one undo step, keeping each range’s other styles', () => {
    const { editor, graph, pageId, page2, text } = setup()
    const runs = [
      run(0, 5, { fontWeight: 700, fills: red }),
      run(6, 5, { fontFamily: 'Roboto', fontSize: 20 })
    ]
    const heading = text(pageId, { styleRuns: runs, letterSpacing: { value: 2, unit: 'PIXELS' } })
    const other = text(page2, {})
    const untouched = text(pageId, { fontFamily: 'Inter', fontWeight: 600 })
    const untouchedBefore = structuredClone(untouched)
    const missing = byFamily(missingFonts(graph, fonts))

    const replaced = replaceFonts(
      editor,
      new Map([
        [missing['Proxima Nova Regular'].key, INTER_REGULAR],
        [missing['Proxima Nova Bold'].key, INTER_BOLD]
      ])
    )

    expect(replaced).toBe(2)
    const after = graph.getNode(heading.id)
    expect(after).toMatchObject({
      fontFamily: 'Inter',
      fontWeight: 400,
      fontStyle: 'Regular',
      letterSpacing: { value: 2, unit: 'PIXELS' }
    })
    // The bold range takes Inter's bold from the text, the Roboto range keeps Roboto: as they were.
    expect(after?.styleRuns).toEqual(runs)
    expect(graph.getNode(other.id)?.fontFamily).toBe('Inter')
    expect(graph.getNode(untouched.id)).toEqual(untouchedBefore)
    expect(missingFonts(graph, fonts)).toEqual([])

    editor.undo.undo()
    expect(graph.getNode(heading.id)).toMatchObject({ fontFamily: 'Proxima Nova', styleRuns: runs })
    expect(graph.getNode(other.id)?.fontFamily).toBe('Proxima Nova')
    expect(editor.undo.canUndo).toBe(false)
  })

  test('names a range’s face where the text no longer gives it the one it had or takes', () => {
    const { editor, graph, pageId, text } = setup()
    const node = text(pageId, {
      fontFamily: 'Inter',
      styleRuns: [
        run(0, 5, { fontFamily: 'Proxima Nova', fills: red }),
        run(6, 5, { fontSize: 24 })
      ]
    })
    const plain = text(pageId, { styleRuns: [run(0, 5, { fontWeight: 700 })] })
    const missing = byFamily(missingFonts(graph, fonts))

    // Only the regular face is replaced; the bold range of the second text keeps its face.
    replaceFonts(editor, new Map([[missing['Proxima Nova Regular'].key, INTER_BOLD]]))

    expect(graph.getNode(node.id)?.styleRuns).toEqual([
      run(0, 5, {
        fontFamily: 'Inter',
        fontWeight: 700,
        italic: false,
        fontStyle: 'Bold',
        fills: red
      }),
      run(6, 5, { fontSize: 24 })
    ])
    expect(graph.getNode(plain.id)).toMatchObject({ fontFamily: 'Inter', fontWeight: 700 })
    expect(graph.getNode(plain.id)?.styleRuns).toEqual([
      run(0, 5, { fontFamily: 'Proxima Nova', fontWeight: 700, italic: false, fontStyle: null })
    ])
  })

  test('keeps a text on its text style, which is replaced alike', () => {
    const { editor, graph, pageId, text } = setup()
    const style = graph.createNode('TEXT', internalCanvas(graph).id, {
      sharedStyleType: 'TEXT',
      fontFamily: 'Proxima Nova',
      source: { ...createDefaultSourceMetadata(), id: 'S:heading,' }
    })
    const node = text(pageId, { textStyleId: 'S:heading,' })
    const missing = byFamily(missingFonts(graph, fonts))

    replaceFonts(editor, new Map([[missing['Proxima Nova Regular'].key, INTER_REGULAR]]))

    expect(graph.getNode(style.id)?.fontFamily).toBe('Inter')
    expect(graph.getNode(node.id)).toMatchObject({ fontFamily: 'Inter', textStyleId: 'S:heading,' })
  })

  test('replaces an instance’s text through its main component on another page', () => {
    const { editor, graph, pageId, page2, text } = setup()
    const component = graph.createNode('COMPONENT', page2, { width: 100, height: 40 })
    text(component.id, {})
    const instance = graph.createInstance(component.id, pageId)
    if (!instance) throw new Error('Expected an instance')
    const copy = () => graph.getNode(instance.childIds[0])
    expect(copy()?.fontFamily).toBe('Proxima Nova')
    const missing = byFamily(missingFonts(graph, fonts))

    replaceFonts(editor, new Map([[missing['Proxima Nova Regular'].key, INTER_REGULAR]]))

    expect(copy()?.fontFamily).toBe('Inter')
    expect(missingFonts(graph, fonts)).toEqual([])
    editor.undo.undo()
    editor.flushComponentSync()
    expect(copy()?.fontFamily).toBe('Proxima Nova')
  })
})

describe('Suggested replacement', () => {
  test('is the face the text draws in meanwhile, nearest in weight', async () => {
    const { graph, pageId, text } = setup()
    text(pageId, { fontWeight: 600, fontFamily: 'Gotham' })
    const [missing] = missingFonts(graph, fonts)
    expect(await suggestReplacement(graph, missing, catalog)).toEqual({
      family: 'Inter',
      style: 'Semi Bold',
      weight: 600,
      italic: false
    })
  })

  test('is the nearest face of a family that is there but lacks the face', async () => {
    const { graph, pageId, text } = setup()
    text(pageId, { fontFamily: 'Roboto', fontWeight: 900 })
    const roboto = missingFonts(graph, new TestFonts(new Set(['Inter']), new Set(['Roboto'])))
    expect(roboto).toHaveLength(1)
    expect(await suggestReplacement(graph, roboto[0], catalog)).toMatchObject({
      family: 'Roboto',
      style: 'Regular'
    })
  })

  test('is a font of the text’s writing system where it needs one', async () => {
    const { graph, pageId, text } = setup()
    text(pageId, { fontFamily: 'Dubai', text: 'مرحبا بالعالم' })
    const [missing] = missingFonts(graph, fonts)
    expect((await suggestReplacement(graph, missing, catalog)).family).toBe('Noto Naskh Arabic')
  })
})
