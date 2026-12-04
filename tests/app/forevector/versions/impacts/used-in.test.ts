import { describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'

import { outdatedInstances } from '@/app/forevector/versions/impacts/outdated'
import { componentUsage, filesUsing } from '@/app/forevector/versions/impacts/used-in'

/** A page with a Button component and two instances of it in Hero, one bound to a colour. */
function design() {
  const graph = new SceneGraph()
  const page = graph.getPages()[0].id
  const button = graph.createNode('COMPONENT', page, {
    name: 'Button/Primary',
    width: 80,
    height: 32
  })
  const hero = graph.createNode('FRAME', page, { name: 'Hero', width: 400, height: 300 })
  const first = graph.createNode('INSTANCE', hero.id, { name: 'Button', componentId: button.id })
  graph.createNode('INSTANCE', hero.id, { name: 'Button', componentId: button.id })
  graph.updateNode(first.id, { boundVariables: { fills: 'var-primary' } })
  return { graph, button, hero }
}

describe('Used in', () => {
  test('counts a component’s instances per file and lists the files using it', () => {
    const { graph, button } = design()
    const usage = componentUsage(graph)
    expect(usage[button.id]).toBe(2)
    const files = filesUsing(
      [
        { fileKey: 'a', name: 'Landing', at: 0, keys: usage },
        { fileKey: 'b', name: 'Pricing', at: 0, keys: { [button.id]: 5 } },
        { fileKey: 'c', name: 'Empty', at: 0, keys: {} }
      ],
      [button.id]
    )
    expect(files.map((file) => [file.name, file.uses])).toEqual([
      ['Pricing', 5],
      ['Landing', 2]
    ])
  })

  test('counts a frame’s instances that lag their library’s latest revision', () => {
    const { graph, button, hero } = design()
    graph.updateNode(button.id, {
      librarySource: {
        identity: { libraryId: 'lib', assetKey: 'button', revisionId: 'r1' },
        sourceNodeId: null,
        readOnly: true
      }
    })
    expect(outdatedInstances(graph, hero.id, [{ libraryId: 'lib', latestRevisionId: 'r2' }])).toBe(
      2
    )
    expect(outdatedInstances(graph, hero.id, [{ libraryId: 'lib', latestRevisionId: 'r1' }])).toBe(
      0
    )
    expect(outdatedInstances(graph, hero.id, [])).toBe(0)
  })
})
