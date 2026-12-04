import { describe, expect, test } from 'bun:test'

import { strFromU8, unzipSync } from 'fflate'

import { SceneGraph } from '@open-pencil/scene-graph'

import {
  htmlProjectFiles,
  htmlProjectTarget,
  htmlProjectZip,
  projectEntry,
  safeSegment
} from '@/app/forevector/export/html-project'

/** A 1×1 PNG. */
const PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0xf8, 0xcf, 0xc0, 0xf0,
  0x1f, 0x00, 0x05, 0x00, 0x01, 0xff, 0x89, 0x99, 0x3d, 0x1d, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45,
  0x4e, 0x44, 0xae, 0x42, 0x60, 0x82
])

function cardDocument() {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]
  const card = graph.createNode('FRAME', page.id, {
    name: 'Pricing / card',
    width: 320,
    height: 200,
    fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 1 }, opacity: 1, visible: true }]
  })
  graph.images.set('photo', PNG)
  graph.createNode('RECTANGLE', card.id, {
    name: 'Photo',
    x: 16,
    y: 16,
    width: 120,
    height: 80,
    fills: [
      {
        type: 'IMAGE',
        imageHash: 'photo',
        imageScaleMode: 'FILL',
        color: { r: 0, g: 0, b: 0, a: 1 },
        opacity: 1,
        visible: true
      }
    ]
  })
  return { graph, page, card }
}

describe('an HTML project', () => {
  test('names its entries inside its folder, never outside it', () => {
    expect(safeSegment('Pricing / card')).toBe('Pricing _ card')
    expect(safeSegment('..')).toBeNull()
    expect(safeSegment('.hidden')).toBe('hidden')
    expect(projectEntry('Card', 'index.assets/images/image-1.png')).toBe(
      'Card/index.assets/images/image-1.png'
    )
    expect(projectEntry('Card', '../../etc/passwd')).toBeNull()
    expect(projectEntry('Card', '/abs/./file.css')).toBe('Card/abs/file.css')
  })

  test('is the selection, or the page when nothing is selected', () => {
    const state = { selectedIds: new Set<string>(), currentPageId: 'page' }
    expect(htmlProjectTarget({ state } as never)).toEqual({ scope: 'page', pageId: 'page' })
    state.selectedIds.add('a')
    expect(htmlProjectTarget({ state } as never)).toEqual({ scope: 'selection', nodeIds: ['a'] })
  })

  test('holds the page, its stylesheet and its pictures as files', async () => {
    const { graph, card } = cardDocument()
    const { folder, files } = await htmlProjectFiles(graph, {
      scope: 'selection',
      nodeIds: [card.id]
    })
    expect(folder).toBe('Pricing _ card')
    const paths = files.map((file) => file.path)
    expect(paths[0]).toBe('index.html')
    expect(paths).toContain('index.assets/tomadora.css')
    const html = strFromU8(files[0].content)
    expect(html).toContain('<link rel="stylesheet" href="index.assets/tomadora.css">')
    const picture = paths.find((path) => path.startsWith('index.assets/images/'))
    expect(picture).toBeDefined()
    expect(html).toContain(String(picture))
    expect(html).not.toContain('data:image/png')
  })

  test('zips into one folder named after what was exported', async () => {
    const { graph, card, page } = cardDocument()
    const zip = await htmlProjectZip(graph, { scope: 'selection', nodeIds: [card.id] })
    expect(zip.fileName).toBe('Pricing _ card.zip')
    expect(zip.mime).toBe('application/zip')
    const entries = Object.keys(unzipSync(zip.bytes))
    expect(entries).toContain('Pricing _ card/index.html')
    expect(entries).toContain('Pricing _ card/index.assets/tomadora.css')
    expect(entries.every((entry) => entry.startsWith('Pricing _ card/'))).toBe(true)
    const pageZip = await htmlProjectZip(graph, { scope: 'page', pageId: page.id })
    expect(Object.keys(unzipSync(pageZip.bytes))).toContain(`${page.name}/index.html`)
  })
})
