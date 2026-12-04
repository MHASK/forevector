import { describe, expect, test } from 'bun:test'

import {
  colorUses,
  createEditor,
  documentColors,
  findLayers,
  findTextRanges,
  replaceColorUses,
  replaceTextInLayers,
  searchLayers,
  searchNeedle,
  textReplacementChanges
} from '@open-pencil/core'
import type { Fill } from '@open-pencil/scene-graph'
import type { Color } from '@open-pencil/scene-graph/primitives'

const RED: Color = { r: 1, g: 0, b: 0, a: 1 }
const BLUE: Color = { r: 0, g: 0, b: 1, a: 1 }

function solid(color: Color, opacity = 1): Fill {
  return { type: 'SOLID', color, opacity, visible: true }
}

function setup() {
  const editor = createEditor()
  const { graph } = editor
  const pageId = graph.getPages()[0].id
  return { editor, graph, pageId }
}

describe('layer search', () => {
  test('finds names and text content without regard to case, in the layers panel order', () => {
    const { graph, pageId } = setup()
    const back = graph.createNode('FRAME', pageId, { name: 'Sign in card' })
    const label = graph.createNode('TEXT', back.id, { name: 'Label', text: 'Sign IN now, sign in' })
    const front = graph.createNode('RECTANGLE', pageId, { name: 'SIGN IN button' })
    graph.createNode('ELLIPSE', pageId, { name: 'Dot' })

    const matches = findLayers(graph, pageId, { text: 'sign in' })

    // The front-most layer is listed first, and a frame's layers right after it.
    expect(matches.map((match) => match.id)).toEqual([front.id, back.id, label.id])
    expect(matches.find((match) => match.id === label.id)).toEqual({
      id: label.id,
      inName: false,
      inText: 2
    })
  })

  test('lists an auto layout frame’s layers in its flow', () => {
    const { graph, pageId } = setup()
    const row = graph.createNode('FRAME', pageId, { name: 'Row', layoutMode: 'HORIZONTAL' })
    const first = graph.createNode('TEXT', row.id, { name: 'Item one', text: 'Item one' })
    const second = graph.createNode('TEXT', row.id, { name: 'Item two', text: 'Item two' })

    expect(findLayers(graph, pageId, { text: 'item' }).map((match) => match.id)).toEqual([
      first.id,
      second.id
    ])
  })

  test('keeps to the kinds asked for, and lists every layer of them for no text', () => {
    const { graph, pageId } = setup()
    const frame = graph.createNode('FRAME', pageId, { name: 'Hero' })
    const photo = graph.createNode('RECTANGLE', frame.id, {
      name: 'Hero photo',
      fills: [{ ...solid(RED), type: 'IMAGE' }]
    })
    const shape = graph.createNode('RECTANGLE', frame.id, { name: 'Hero shape' })

    const ids = (kinds: Parameters<typeof findLayers>[2]['kinds'], text = 'hero') =>
      findLayers(graph, pageId, { text, kinds }).map((match) => match.id)
    expect(ids(['image'])).toEqual([photo.id])
    expect(ids(['shape'])).toEqual([shape.id])
    expect(ids(['frame', 'image'])).toEqual([frame.id, photo.id])
    expect(ids(['frame'], '')).toEqual([frame.id])
    expect(ids([], '  ')).toEqual([])
  })

  test('searches a slice of layers at a time', () => {
    const { graph, pageId } = setup()
    for (let index = 0; index < 5; index++)
      graph.createNode('RECTANGLE', pageId, { name: `Card ${index}` })
    const cursor = searchLayers(graph, pageId, { text: 'card' })

    expect(cursor.step(2)).toHaveLength(2)
    expect(cursor.done).toBe(false)
    expect(cursor.step(10)).toHaveLength(3)
    expect(cursor.done).toBe(true)
  })

  test('leaves text content out when asked to', () => {
    const { graph, pageId } = setup()
    graph.createNode('TEXT', pageId, { name: 'Title', text: 'Welcome' })

    expect(findLayers(graph, pageId, { text: 'welcome', content: false })).toEqual([])
  })

  test('finds the layer whose ID is the query only when asked to', () => {
    const { graph, pageId } = setup()
    const card = graph.createNode('FRAME', pageId, { name: 'Card' })
    graph.createNode('RECTANGLE', pageId, { name: 'Other' })

    expect(findLayers(graph, pageId, { text: card.id })).toEqual([])
    expect(findLayers(graph, pageId, { text: ` ${card.id.toUpperCase()} `, id: true })).toEqual([
      { id: card.id, inName: false, inText: 0, inId: true }
    ])
  })
})

describe('text replace', () => {
  test('finds matches without regard to case, also where lower case is longer', () => {
    expect(findTextRanges('Go go GO', searchNeedle('go'))).toEqual([
      [0, 2],
      [3, 5],
      [6, 8]
    ])
    // İ lower-cases to two characters, which must not shift the places after it.
    expect(findTextRanges('İx cat CAT', searchNeedle('cat'))).toEqual([
      [3, 6],
      [7, 10]
    ])
    expect(findTextRanges('anything', searchNeedle(' '))).toEqual([])
  })

  test('keeps the style of the characters it replaces, and every other character’s', () => {
    const changes = textReplacementChanges(
      {
        type: 'TEXT',
        text: 'Hello world, hello',
        styleRuns: [{ start: 6, length: 5, style: { fontWeight: 700 } }],
        textParagraphs: []
      },
      'HELLO',
      'Hi'
    )

    expect(changes?.text).toBe('Hi world, Hi')
    // "world" stays bold where it moved to.
    expect(changes?.styleRuns).toEqual([{ start: 3, length: 5, style: { fontWeight: 700 } }])
  })

  test('a replacement takes the style of the first character it replaces', () => {
    const changes = textReplacementChanges(
      {
        type: 'TEXT',
        text: 'Buy now',
        styleRuns: [{ start: 4, length: 3, style: { fontWeight: 700 } }],
        textParagraphs: []
      },
      'now',
      'today'
    )

    expect(changes?.styleRuns).toEqual([{ start: 4, length: 5, style: { fontWeight: 700 } }])
  })

  test('replaces across layers as one undo step', () => {
    const { editor, graph, pageId } = setup()
    const first = graph.createNode('TEXT', pageId, { text: 'Log in', autoRename: false })
    const second = graph.createNode('TEXT', pageId, { text: 'Please log in', autoRename: false })
    const other = graph.createNode('TEXT', pageId, { text: 'Sign up', autoRename: false })

    const result = replaceTextInLayers(
      editor,
      [first.id, second.id, other.id],
      'log in',
      'Sign in',
      'Replace text'
    )

    expect(result).toEqual({ layers: 2, matches: 2 })
    expect(graph.getNode(first.id)?.text).toBe('Sign in')
    expect(graph.getNode(second.id)?.text).toBe('Please Sign in')
    expect(graph.getNode(other.id)?.text).toBe('Sign up')
    editor.undoAction()
    expect(graph.getNode(first.id)?.text).toBe('Log in')
    expect(graph.getNode(second.id)?.text).toBe('Please log in')
  })
})

describe('colour replace', () => {
  test('lists colours and variables with how many paints use them', () => {
    const { graph, pageId } = setup()
    const collection = graph.createCollection('Colors')
    const brand = graph.createVariable('Brand', 'COLOR', collection.id, BLUE)
    const a = graph.createNode('RECTANGLE', pageId, { fills: [solid(RED)] })
    const b = graph.createNode('RECTANGLE', pageId, {
      fills: [solid(RED)],
      strokes: [{ ...solid(BLUE), weight: 1, align: 'INSIDE' }]
    })
    graph.bindVariable(b.id, 'strokes/0/color', brand.id)

    const colors = documentColors(graph, [a.id, b.id])

    expect(colors.map((entry) => [entry.source.kind, entry.count])).toEqual([
      ['color', 2],
      ['variable', 1]
    ])
  })

  test('gives every use another colour as one undo step', () => {
    const { editor, graph, pageId } = setup()
    const a = graph.createNode('RECTANGLE', pageId, { fills: [solid(RED)] })
    const b = graph.createNode('ELLIPSE', pageId, { fills: [solid(BLUE), solid(RED, 0.5)] })
    const uses = colorUses(graph, graph.getNode(pageId)?.childIds ?? [], {
      kind: 'color',
      color: RED,
      opacity: 1
    })

    const changed = replaceColorUses(
      editor,
      uses,
      { kind: 'color', color: BLUE, opacity: 0.8 },
      'Replace color'
    )

    expect(changed).toBe(1)
    expect(graph.getNode(a.id)?.fills[0]).toMatchObject({ color: BLUE, opacity: 0.8 })
    // The same colour at another opacity is another colour.
    expect(graph.getNode(b.id)?.fills[1]).toMatchObject({ color: RED, opacity: 0.5 })
    editor.undoAction()
    expect(graph.getNode(a.id)?.fills[0]).toMatchObject({ color: RED, opacity: 1 })
  })

  test('binds a colour’s uses to a variable, and unbinds a variable’s for a colour', () => {
    const { editor, graph, pageId } = setup()
    const collection = graph.createCollection('Colors')
    const brand = graph.createVariable('Brand', 'COLOR', collection.id, BLUE)
    const a = graph.createNode('RECTANGLE', pageId, { fills: [solid(RED)] })
    const b = graph.createNode('RECTANGLE', pageId, { fills: [solid(RED)] })

    replaceColorUses(
      editor,
      colorUses(graph, [a.id, b.id], { kind: 'color', color: RED, opacity: 1 }),
      { kind: 'variable', variableId: brand.id },
      'Replace color'
    )

    expect(graph.getNode(a.id)?.boundVariables['fills/0/color']).toBe(brand.id)
    expect(graph.getNode(b.id)?.fills[0].color).toMatchObject({ r: 0, g: 0, b: 1 })

    replaceColorUses(
      editor,
      colorUses(graph, [a.id, b.id], { kind: 'variable', variableId: brand.id }),
      { kind: 'color', color: RED, opacity: 1 },
      'Replace color'
    )

    expect(graph.getNode(a.id)?.boundVariables['fills/0/color']).toBeUndefined()
    expect(graph.getNode(a.id)?.fills[0].color).toMatchObject({ r: 1, g: 0, b: 0 })
    editor.undoAction()
    expect(graph.getNode(a.id)?.boundVariables['fills/0/color']).toBe(brand.id)
    editor.undoAction()
    expect(graph.getNode(a.id)?.boundVariables['fills/0/color']).toBeUndefined()
    expect(graph.getNode(b.id)?.fills[0].color).toMatchObject({ r: 1, g: 0, b: 0 })
  })

  test('a colour without an opacity keeps the paint’s, and a page is no layer', () => {
    const { editor, graph, pageId } = setup()
    const a = graph.createNode('RECTANGLE', pageId, { fills: [solid(RED, 0.4)] })

    replaceColorUses(
      editor,
      colorUses(graph, [pageId], { kind: 'color', color: RED, opacity: 0.4 }),
      { kind: 'color', color: BLUE },
      'Replace color'
    )

    expect(graph.getNode(a.id)?.fills[0]).toMatchObject({ color: BLUE, opacity: 0.4 })
    expect(documentColors(graph, [pageId]).map((entry) => entry.count)).toEqual([1])
  })
})
