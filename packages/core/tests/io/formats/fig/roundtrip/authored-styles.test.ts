import { describe, expect, setDefaultTimeout, test } from 'bun:test'

import { open } from '#core-tests/helpers/fig/archive'
import { fixtureBytes, layerNamed } from '#core-tests/helpers/fig/patch'

import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { initCodec } from '@open-pencil/kiwi/fig/codec'
import { SceneGraph, type Fill } from '@open-pencil/scene-graph'

import { createEditor } from '#core/editor'

setDefaultTimeout(60_000)

const red: Fill = { type: 'SOLID', color: { r: 1, g: 0, b: 0, a: 1 }, opacity: 1, visible: true }
const blue: Fill = { type: 'SOLID', color: { r: 0, g: 0, b: 1, a: 1 }, opacity: 1, visible: true }

describe('styles made in the panel', () => {
  test('keep their order, names, descriptions, values and users through a .fig', async () => {
    await initCodec()
    const graph = new SceneGraph()
    const pageId = graph.getPages()[0].id
    const editor = createEditor({ graph })
    const rect = graph.createNode('RECTANGLE', pageId, { name: 'Target', fills: [red] })
    const first = editor.createSharedStyle('fill', { name: 'Brand/First', from: rect.id })
    const second = editor.createSharedStyle('fill', {
      name: 'Brand/Second',
      description: 'Links',
      from: rect.id,
      applyTo: [rect.id]
    })
    if (!first || !second) throw new Error('no style')
    editor.updateSharedStyle(second, { fills: [blue] })
    editor.moveSharedStyle(second, { before: first })

    const reimported = await parseFigFile((await exportFigFile(graph)).buffer as ArrayBuffer)
    const reader = createEditor({ graph: reimported })
    const styles = reader.listSharedStyles('fill')
    expect(styles.map((style) => style.name)).toEqual(['Brand/Second', 'Brand/First'])
    expect(styles[0]?.description).toBe('Links')
    const target = [...reimported.getAllNodes()].find((node) => node.name === 'Target')
    expect(target?.fillStyleId).toBe(styles[0]?.id)
    expect(target?.fills[0]?.color).toEqual(blue.color)
    expect(reimported.getNode(styles[0]?.nodeId ?? '')?.fills[0]?.color).toEqual(blue.color)
  })
})

describe('styles made in an opened file', () => {
  test('are patched into it in list order, and a deleted one leaves its users detached', async () => {
    const graph = await open(await fixtureBytes())
    const editor = createEditor({ graph })
    const target = layerNamed(graph, 'A')
    const kept = editor.createSharedStyle('fill', { name: 'Kept', from: target.id })
    const moved = editor.createSharedStyle('fill', { name: 'Moved', from: target.id })
    const removed = editor.createSharedStyle('fill', {
      name: 'Removed',
      from: target.id,
      applyTo: [target.id]
    })
    if (!kept || !moved || !removed) throw new Error('no style')
    editor.moveSharedStyle(moved, { before: kept, name: 'Group/Moved' })
    editor.updateSharedStyle(kept, { fills: [blue], description: 'Blue' })
    editor.deleteSharedStyles([removed])

    const reopened = await open(await exportFigFile(graph))
    const reader = createEditor({ graph: reopened })
    expect(reader.listSharedStyles('fill').map((style) => style.name)).toEqual([
      'Group/Moved',
      'Kept'
    ])
    expect(reader.listSharedStyles('fill')[1]?.description).toBe('Blue')
    expect(layerNamed(reopened, 'A').fillStyleId).toBeNull()
  })
})
