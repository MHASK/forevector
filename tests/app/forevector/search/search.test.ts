import 'fake-indexeddb/auto'
import { describe, expect, test } from 'bun:test'

import { createEditorStore } from '@/app/editor/session'
import { colorScopeLayers, replaceColor, scopeColors } from '@/app/forevector/search/colors'
import { replaceTextMatches } from '@/app/forevector/search/replace'
import {
  runLayerSearch,
  searchMatchCount,
  searchRowAt,
  searchRowCount,
  searchRowOf,
  steppedMatch,
  textMatchIds
} from '@/app/forevector/search/run'
import { highlightParts, matchSnippet } from '@/app/forevector/search/snippet'
import { closeLayerSearch, layerSearchState, openLayerSearch } from '@/app/forevector/search/state'
import { leftPanelView } from '@/app/forevector/workspace'

function setup() {
  const store = createEditorStore()
  const firstPage = store.state.currentPageId
  const secondPage = store.graph.addPage('Second').id
  return { store, graph: store.graph, firstPage, secondPage }
}

describe('layer search runner', () => {
  test('searches every page in page order, a slice at a time', async () => {
    const { store, graph, firstPage, secondPage } = setup()
    const a = graph.createNode('RECTANGLE', firstPage, { name: 'Card A' })
    const b = graph.createNode('TEXT', secondPage, { name: 'Title', text: 'A card here' })
    graph.createNode('RECTANGLE', secondPage, { name: 'Other' })
    let progress = 0

    const groups = await runLayerSearch(store, { text: 'card' }, 'file', {
      signal: new AbortController().signal,
      onProgress: () => progress++,
      sliceMs: 0
    })

    expect(groups.map((group) => group.pageId)).toEqual([firstPage, secondPage])
    expect(groups.flatMap((group) => group.matches.map((match) => match.id))).toEqual([a.id, b.id])
    expect(progress).toBeGreaterThan(0)
  })

  test('keeps to the page shown when asked to', async () => {
    const { store, graph, firstPage, secondPage } = setup()
    graph.createNode('RECTANGLE', firstPage, { name: 'Card A' })
    graph.createNode('RECTANGLE', secondPage, { name: 'Card B' })

    const groups = await runLayerSearch(store, { text: 'card' }, 'page', {
      signal: new AbortController().signal
    })

    expect(groups.map((group) => group.pageId)).toEqual([firstPage])
  })

  test('stops once its signal aborts', async () => {
    const { store, graph, firstPage } = setup()
    graph.createNode('RECTANGLE', firstPage, { name: 'Card' })
    const controller = new AbortController()
    controller.abort()

    expect(
      runLayerSearch(store, { text: 'card' }, 'file', { signal: controller.signal })
    ).rejects.toThrow()
  })
})

describe('results list', () => {
  const groups = [
    {
      pageId: 'p1',
      matches: [
        { id: 'a', inName: true, inText: 0 },
        { id: 'b', inName: false, inText: 2 }
      ]
    },
    { pageId: 'p2', matches: [{ id: 'c', inName: true, inText: 1 }] }
  ]

  test('has a heading row per page and a row per match', () => {
    expect(searchRowCount(groups)).toBe(5)
    expect(searchRowAt(groups, 0)).toEqual({ kind: 'page', pageId: 'p1', count: 2 })
    expect(searchRowAt(groups, 2)).toMatchObject({ kind: 'match', match: { id: 'b' } })
    expect(searchRowAt(groups, 3)).toEqual({ kind: 'page', pageId: 'p2', count: 1 })
    expect(searchRowAt(groups, 4)).toMatchObject({ kind: 'match', pageId: 'p2' })
    expect(searchRowAt(groups, 5)).toBeNull()
    expect(searchRowOf(groups, 'c')).toBe(4)
    expect(searchMatchCount(groups)).toBe(3)
  })

  test('steps through the matches across pages, round from either end', () => {
    expect(steppedMatch(groups, null, 1)?.id).toBe('a')
    expect(steppedMatch(groups, null, -1)?.id).toBe('c')
    expect(steppedMatch(groups, 'b', 1)?.id).toBe('c')
    expect(steppedMatch(groups, 'c', 1)?.id).toBe('a')
    expect(steppedMatch(groups, 'a', -1)?.id).toBe('c')
    expect(steppedMatch([], 'a', 1)).toBeNull()
  })

  test('replaces only where the words matched', () => {
    expect(textMatchIds(groups)).toEqual(['b', 'c'])
  })

  test('marks what matched, and starts a long text near its match', () => {
    expect(highlightParts('Sign in, sign up', 'sign')).toEqual([
      { text: 'Sign', hit: true },
      { text: ' in, ', hit: false },
      { text: 'sign', hit: true },
      { text: ' up', hit: false }
    ])
    expect(matchSnippet('Short  text', 'text')).toBe('Short text')
    expect(matchSnippet(`${'word '.repeat(10)}needle`, 'needle')).toBe('…word word needle')
  })
})

describe('search state', () => {
  test('Mod+F opens the search in the File view with the caret in its field', () => {
    const store = createEditorStore()
    leftPanelView.value = 'brand'

    openLayerSearch(store)

    expect<string>(leftPanelView.value).toBe('file')
    expect(layerSearchState(store)).toMatchObject({ open: true, focusPending: true })
    closeLayerSearch(store)
    expect(layerSearchState(store).open).toBe(false)
    // Each document has a search of its own.
    expect(layerSearchState(createEditorStore()).open).toBe(false)
  })
})

describe('replace', () => {
  test('replaces the words found across pages as one undo step', async () => {
    const { store, graph, firstPage, secondPage } = setup()
    const one = graph.createNode('TEXT', firstPage, { text: 'Log in', autoRename: false })
    const two = graph.createNode('TEXT', secondPage, { text: 'Log in here', autoRename: false })
    const groups = await runLayerSearch(store, { text: 'log in' }, 'file', {
      signal: new AbortController().signal
    })

    const result = await replaceTextMatches(store, groups, 'log in', 'Sign in')

    expect(result).toEqual({ layers: 2, matches: 2 })
    expect(graph.getNode(one.id)?.text).toBe('Sign in')
    expect(graph.getNode(two.id)?.text).toBe('Sign in here')
    store.undoAction()
    expect(graph.getNode(one.id)?.text).toBe('Log in')
    expect(graph.getNode(two.id)?.text).toBe('Log in here')
  })

  test('replaces only in the results asked for', async () => {
    const { store, graph, firstPage } = setup()
    const one = graph.createNode('TEXT', firstPage, { text: 'Log in', autoRename: false })
    const two = graph.createNode('TEXT', firstPage, { text: 'Log in', autoRename: false })
    const groups = await runLayerSearch(store, { text: 'log' }, 'file', {
      signal: new AbortController().signal
    })

    await replaceTextMatches(store, groups, 'log', 'Sign', new Set([two.id]))

    expect(graph.getNode(one.id)?.text).toBe('Log in')
    expect(graph.getNode(two.id)?.text).toBe('Sign in')
  })

  test('replaces a colour across the whole file as one undo step', async () => {
    const { store, graph, firstPage, secondPage } = setup()
    const red = { r: 1, g: 0, b: 0, a: 1 }
    const blue = { r: 0, g: 0, b: 1, a: 1 }
    const fill = { type: 'SOLID' as const, color: red, opacity: 1, visible: true }
    const a = graph.createNode('RECTANGLE', firstPage, { fills: [fill] })
    const b = graph.createNode('ELLIPSE', secondPage, { fills: [{ ...fill, opacity: 0.5 }] })

    const layers = await colorScopeLayers(store, 'file')
    const colors = scopeColors(store, layers)
    const changed = replaceColor(store, layers, colors[0].source, { kind: 'color', color: blue })

    expect(changed).toBe(1)
    expect(graph.getNode(a.id)?.fills[0].color).toMatchObject(blue)
    // The same colour at another opacity is another colour in the list.
    expect(graph.getNode(b.id)?.fills[0].color).toMatchObject(red)
    store.undoAction()
    expect(graph.getNode(a.id)?.fills[0].color).toMatchObject(red)
  })
})
