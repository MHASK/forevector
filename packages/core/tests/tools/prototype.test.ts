import { describe, expect, test } from 'bun:test'

import * as v from 'valibot'

import { createDocumentGraph } from '@open-pencil/core'
import { FigmaAPI } from '@open-pencil/core/figma-api'

import { getPrototype, setPrototype } from '#core/tools/prototype'

/** A design file with two screens and a button on the first. */
function screens() {
  const graph = createDocumentGraph('design', 'light')
  const figma = new FigmaAPI(graph)
  const page = figma.currentPage.id
  const home = graph.createNode('FRAME', page, { name: 'Home', width: 390, height: 844 })
  const details = graph.createNode('FRAME', page, { name: 'Details', x: 500, width: 390 })
  const button = graph.createNode('RECTANGLE', home.id, { name: 'Button' })
  return { graph, figma, home: home.id, details: details.id, button: button.id }
}

const layerSchema = v.looseObject({
  interactions: v.array(
    v.looseObject({
      id: v.string(),
      trigger: v.string(),
      actions: v.array(v.looseObject({ type: v.string() }))
    })
  ),
  flowStart: v.nullable(v.looseObject({ name: v.string() })),
  scrollBehavior: v.string()
})
const pageSchema = v.looseObject({
  flows: v.array(v.looseObject({ frame: v.string(), name: v.string() })),
  interactive: v.array(v.string())
})

describe('prototype tools', () => {
  test('an interaction written is read back, and the page lists it and its flow', async () => {
    const { graph, figma, home, details, button } = screens()
    await setPrototype.execute(figma, {
      id: button,
      interactions: [
        {
          trigger: 'ON_CLICK',
          actions: [
            {
              type: 'NAVIGATE',
              destination: details,
              transition: { kind: 'PUSH', direction: 'LEFT', duration: 0.4, easing: 'ease-out' }
            }
          ]
        }
      ],
      scrollBehavior: 'FIXED'
    })
    await setPrototype.execute(figma, { id: home, flowStart: { name: 'Onboarding' } })

    const read = v.parse(layerSchema, await getPrototype.execute(figma, { id: button }))
    expect(read.scrollBehavior).toBe('FIXED')
    expect(read.interactions).toHaveLength(1)
    expect(read.interactions[0].actions[0]).toMatchObject({
      type: 'NAVIGATE',
      destination: details,
      transition: { kind: 'PUSH', direction: 'LEFT', duration: 0.4 }
    })
    const action = graph.getNode(button)?.reactions[0].actions[0]
    expect(action?.type === 'NODE' && action.transition?.style).toBe('PUSH_FROM_RIGHT')

    const page = v.parse(pageSchema, await getPrototype.execute(figma, {}))
    expect(page.flows).toEqual([{ frame: home, name: 'Onboarding', description: '' }])
    expect(page.interactive).toEqual([button])
  })

  test('an interaction kept by its ID keeps what it does not restate', async () => {
    const { graph, figma, details, button } = screens()
    await setPrototype.execute(figma, {
      id: button,
      interactions: [
        {
          trigger: 'ON_CLICK',
          actions: [{ type: 'NAVIGATE', destination: details, transition: { kind: 'DISSOLVE' } }]
        }
      ]
    })
    const [first] = graph.getNode(button)?.reactions ?? []
    await setPrototype.execute(figma, {
      id: button,
      interactions: [{ id: first.id, trigger: 'ON_HOVER', actions: [{ type: 'NAVIGATE' }] }]
    })
    const [kept] = graph.getNode(button)?.reactions ?? []
    expect(kept.id).toBe(first.id)
    expect(kept.trigger.type).toBe('ON_HOVER')
    expect(kept.actions[0]).toMatchObject({ destinationId: details })
    expect(kept.actions[0].type === 'NODE' && kept.actions[0].transition?.style).toBe('DISSOLVE')
  })

  test('a layer inside a frame starts no flow, and a missing destination is refused', async () => {
    const { figma, button } = screens()
    expect(await setPrototype.execute(figma, { id: button, flowStart: { name: 'Flow' } })).toEqual(
      expect.objectContaining({ error: expect.any(String) })
    )
    expect(
      await setPrototype.execute(figma, {
        id: button,
        interactions: [
          { trigger: 'ON_CLICK', actions: [{ type: 'NAVIGATE', destination: 'gone' }] }
        ]
      })
    ).toEqual(expect.objectContaining({ error: expect.any(String) }))
  })
})
