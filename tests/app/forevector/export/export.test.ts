import { describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'

import { createEditorStore } from '@/app/editor/session'
import {
  bulkExportFileCount,
  bulkExportOpen,
  bulkExportRequests,
  layersWithExports,
  openBulkExport
} from '@/app/forevector/export/bulk'
import {
  exportScaleText,
  exportSettingLabel,
  exportSettingOptions,
  parseExportScale
} from '@/app/forevector/export/settings'

describe('export settings', () => {
  test('the scale field takes a scale or a fixed width or height', () => {
    expect(parseExportScale('2')).toEqual({ scale: 2 })
    expect(parseExportScale('0.5x')).toEqual({ scale: 0.5 })
    expect(parseExportScale(' 512w ')).toEqual({ size: { type: 'WIDTH', value: 512 } })
    expect(parseExportScale('64H')).toEqual({ size: { type: 'HEIGHT', value: 64 } })
    expect(parseExportScale('0')).toBeNull()
    expect(parseExportScale('big')).toBeNull()
  })

  test('a setting reads back as its field and its list label', () => {
    expect(exportScaleText({ scale: 2 })).toBe('2x')
    expect(exportScaleText({ scale: 1, size: { type: 'WIDTH', value: 512 } })).toBe('512w')
    expect(exportSettingLabel({ scale: 1, format: 'png' })).toBe('PNG')
    expect(exportSettingLabel({ scale: 2, format: 'png' })).toBe('2x PNG')
    expect(exportSettingLabel({ scale: 1, format: 'svg' })).toBe('SVG')
  })

  test('a fixed size renders at the scale that makes it', () => {
    const graph = new SceneGraph()
    const node = graph.createNode('FRAME', graph.getPages()[0].id, { width: 200, height: 100 })
    const options = exportSettingOptions(
      { scale: 1, format: 'png', size: { type: 'WIDTH', value: 400 }, suffix: '-wide' },
      node
    )
    expect(options).toEqual({ scale: 2, suffix: '-wide' })
  })

  test('SVG takes its options, with defaults for what the setting leaves out', () => {
    const options = exportSettingOptions({ scale: 1, format: 'svg', svgOutlineText: false })
    expect(options.svg).toEqual({
      layerIds: false,
      outlineText: false,
      simplifyStroke: true,
      useAbsoluteBounds: false
    })
  })
})

describe('bulk export', () => {
  function file() {
    const graph = new SceneGraph()
    const first = graph.getPages()[0]
    const second = graph.addPage('Icons')
    const frame = graph.createNode('FRAME', first.id, {
      name: 'Home',
      exportSettings: [
        { scale: 1, format: 'png' },
        { scale: 2, format: 'png' }
      ]
    })
    graph.createNode('RECTANGLE', frame.id, { name: 'Plain' })
    const nested = graph.createNode('VECTOR', frame.id, {
      name: 'Logo',
      exportSettings: [{ scale: 1, format: 'svg' }]
    })
    const icon = graph.createNode('VECTOR', second.id, {
      name: 'Star',
      exportSettings: [{ scale: 1, format: 'pdf' }]
    })
    return { graph, frame, nested, icon }
  }

  test('lists every layer set to export, page by page, top down', () => {
    const { graph, frame, nested, icon } = file()
    const layers = layersWithExports(graph)
    expect(layers.map((layer) => [layer.name, layer.pageName])).toEqual([
      ['Home', graph.getPages()[0].name],
      ['Logo', graph.getPages()[0].name],
      ['Star', 'Icons']
    ])
    expect(layers.map((layer) => layer.nodeId)).toEqual([frame.id, nested.id, icon.id])
  })

  test('counts and renders one file per setting of each ticked layer', () => {
    const { graph, frame, icon } = file()
    const layers = layersWithExports(graph)
    const ticked = new Set([frame.id, icon.id])
    expect(bulkExportFileCount(layers, ticked)).toBe(3)
    const requests = bulkExportRequests(graph, layers, ticked)
    expect(requests.map((request) => [request.target, request.formatId])).toEqual([
      [{ scope: 'node', nodeId: frame.id }, 'png'],
      [{ scope: 'node', nodeId: frame.id }, 'png'],
      [{ scope: 'node', nodeId: icon.id }, 'pdf']
    ])
    expect(requests[1].options).toEqual({ scale: 2 })
  })

  test("the shortcut's store and the dialog's tab store open the same dialog", () => {
    const store = createEditorStore()
    // The shell holds a proxy of the active tab's store; the dialog its tab's own.
    const shell = { state: store.state }
    const tab = { state: store.state }
    openBulkExport(shell)
    expect(bulkExportOpen(tab).value).toBe(true)
  })
})
