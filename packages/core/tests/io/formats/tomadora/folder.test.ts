import { describe, expect, test } from 'bun:test'

import {
  expectSameGraph,
  folderBytes,
  memoryReader,
  richGraph,
  roundTrip,
  textOf
} from '#core-tests/helpers/tomadora'

import {
  decodeTomadoraFolder,
  encodeTomadoraFolder,
  IORegistry,
  BUILTIN_IO_FORMATS,
  tomadoraFormat
} from '@open-pencil/core/io'
import { expectDefined } from '@open-pencil/test-support/assert'

describe('.tomadora folder', () => {
  test('reads back every layer, field, variable and image it wrote', async () => {
    const graph = richGraph()
    const result = await roundTrip(graph)
    expect(result.formatVersion).toBe(1)
    expect(result.readOnly).toBe(false)
    expect(result.migratedFrom).toBeNull()
    expectSameGraph(result.graph, graph)
  })

  test('writes the same bytes every time, and again after reading them back', async () => {
    const graph = richGraph()
    const first = encodeTomadoraFolder(graph)
    expect(encodeTomadoraFolder(graph)).toEqual(first)
    const again = encodeTomadoraFolder((await roundTrip(graph)).graph)
    expect(again).toEqual(first)
    expect(first.map((file) => file.path)).toEqual(first.map((file) => file.path).toSorted())
  })

  test('lays the document out as pages, sections and one file per frame', () => {
    const paths = encodeTomadoraFolder(richGraph()).map((file) => file.path)
    expect(paths).toEqual([
      'assets/9ff75ae98ea8deea40e08b52dc2b9a878d8bde16.png',
      'assets/cdef89b5f0d0b9d0951a1b450f48a02cee4a8acb.webm',
      'blobs/63d8d35920be456776a35578ade76725c687821ad55d4bb950225fed2d33e6cb.bin',
      'blobs/d67c656e01756650d77717b0839985a056ec28ffe174601d690fc407a2ceffca.bin',
      'comments.json',
      'detached.json',
      'document.json',
      'figma/schema.kiwi.deflate',
      'internal/styles_1-22/page.json',
      'memory.json',
      'pages/page-1_1-2/chip_1-10.json',
      'pages/page-1_1-2/derived.json',
      'pages/page-1_1-2/figma.json',
      'pages/page-1_1-2/flows_1-7/section.json',
      'pages/page-1_1-2/flows_1-7/sign-in_1-8.json',
      'pages/page-1_1-2/flows_1-7/sign-in_1-9.json',
      'pages/page-1_1-2/hero-dark-v2_1-3.json',
      'pages/page-1_1-2/page.json',
      'pages/page-1_1-2/twin_7-7-2.json',
      'pages/page-1_1-2/twin_7-7.json',
      'pages/page-1_1-24/page.json',
      'variables/_detached.json',
      'variables/colors_1-25.json',
      'variables/spacing_1-30.json'
    ])
  })

  test('keeps comments and design memory out of document.json, in their places', async () => {
    const graph = richGraph()
    const files = encodeTomadoraFolder(graph)
    const document = textOf(files, 'document.json')
    expect(document).not.toContain('Looks good')
    expect(document).not.toContain('memory.rules')
    expect(textOf(files, 'comments.json')).toContain('"at": 1')
    expect(textOf(files, 'memory.json')).toContain('"$json": {\n')
    const { graph: read } = await roundTrip(graph)
    expect(read.getNode(read.rootId)?.pluginData.map((entry) => entry.key)).toEqual([
      'first',
      'comments',
      'memory.rules',
      'last'
    ])
  })

  test('writes plugin JSON as JSON, keeping its own key order, and other text as text', () => {
    const files = encodeTomadoraFolder(richGraph())
    const memory = textOf(files, 'memory.json')
    expect(memory.indexOf('"z": 1')).toBeLessThan(memory.indexOf('"a": [1, 2]'))
    const document = textOf(files, 'document.json')
    expect(document).toContain('"value": "{ \\"spaced\\": true }"')
    expect(textOf(files, 'pages/page-1_1-2/hero-dark-v2_1-3.json')).toContain('"speed": 2')
  })

  test('opens through the IO registry from document.json and readAsset', async () => {
    const graph = richGraph()
    const bytes = folderBytes(encodeTomadoraFolder(graph))
    const io = new IORegistry(BUILTIN_IO_FORMATS)
    expect(io.findReader('Checkout.tomadora/document.json')?.id).toBe('tomadora')
    expect(io.findReader('C:\\work\\Checkout.tomadora\\document.json')?.id).toBe('tomadora')
    expect(io.findReader('Checkout.tomadora')?.id).toBe('tomadora')
    expect(io.findReader('package.json', 'application/json')?.id).toBe('pen')
    const { graph: read, sourceFormat } = await io.readDocument({
      name: 'Checkout.tomadora/document.json',
      data: expectDefined(bytes.get('document.json'), 'document.json'),
      readAsset: memoryReader(bytes)
    })
    expect(sourceFormat).toBe('tomadora')
    expectSameGraph(read, graph)
  })

  test('writes through the IO registry as document.json and its assets', async () => {
    const graph = richGraph()
    const result = expectDefined(await tomadoraFormat.writeDocument?.(graph), 'result')
    const files = encodeTomadoraFolder(graph)
    expect(result.data).toBe(textOf(files, 'document.json'))
    expect(result.assets?.map((asset) => asset.path)).toEqual(
      files.map((file) => file.path).filter((path) => path !== 'document.json')
    )
    expect(new IORegistry(BUILTIN_IO_FORMATS).listExportFormats('document')).not.toContain(
      tomadoraFormat
    )
  })

  test('reads a folder whose files arrive in any order', async () => {
    const graph = richGraph()
    const bytes = folderBytes(encodeTomadoraFolder(graph))
    let pending = 0
    const read = async (path: string) => {
      pending++
      await Bun.sleep(pending % 3)
      return bytes.get(path) ?? null
    }
    expectSameGraph((await decodeTomadoraFolder(read)).graph, graph)
  })
})
