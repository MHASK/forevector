import { describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'

import {
  curveBetween,
  flowLabels,
  frameAt,
  pageConnections
} from '@/app/forevector/prototype/connections'
import { newReaction, nodeAction } from '@/app/forevector/prototype/model'

function screens() {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]
  const home = graph.createNode('FRAME', page.id, { name: 'Home', width: 400, height: 800 })
  const details = graph.createNode('FRAME', page.id, {
    name: 'Details',
    x: 600,
    width: 400,
    height: 800
  })
  const button = graph.createNode('RECTANGLE', home.id, {
    name: 'Button',
    x: 20,
    y: 700,
    width: 100,
    height: 40
  })
  return { graph, page, home, details, button }
}

describe('prototype connections', () => {
  test('each action that goes to a layer is a connection; Back and links are not', () => {
    const { graph, page, details, button } = screens()
    graph.updateNode(button.id, {
      reactions: [
        newReaction(details.id),
        { ...newReaction(), actions: [{ type: 'BACK' }, nodeAction('OVERLAY', details.id)] },
        newReaction('missing')
      ]
    })
    const connections = pageConnections(graph, page.id)
    expect(
      connections.map((connection) => [connection.navigation, connection.actionIndex])
    ).toEqual([
      ['NAVIGATE', 0],
      ['OVERLAY', 1]
    ])
  })

  test('a drag connects to the frame under it, never the one the layer is in', () => {
    const { graph, page, home, details, button } = screens()
    expect(frameAt(graph, page.id, { x: 700, y: 100 }, button.id)).toBe(details.id)
    expect(frameAt(graph, page.id, { x: 100, y: 100 }, button.id)).toBeNull()
    expect(frameAt(graph, page.id, { x: 100, y: 100 }, details.id)).toBe(home.id)
    expect(frameAt(graph, page.id, { x: 500, y: 100 }, button.id)).toBeNull()
  })

  test('a curve leaves the side facing its destination and ends on the near side', () => {
    const toRight = curveBetween(
      { x: 0, y: 0, width: 100, height: 40 },
      { x: 300, y: 0, width: 200, height: 400 }
    )
    expect(toRight.start).toEqual({ x: 100, y: 20 })
    expect(toRight.end).toEqual({ x: 300, y: 20 })
    const toLeft = curveBetween(
      { x: 300, y: 0, width: 100, height: 40 },
      { x: 0, y: 0, width: 200, height: 400 }
    )
    expect(toLeft.start.x).toBe(300)
    expect(toLeft.end.x).toBe(200)
  })

  test('flows are labelled by their names', () => {
    const { graph, page, home } = screens()
    graph.updateNode(home.id, {
      flowStartingPoint: { name: 'Sign up', description: '', position: 'a' }
    })
    expect(flowLabels(graph, page.id)).toEqual([{ frameId: home.id, name: 'Sign up' }])
  })
})
