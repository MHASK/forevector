import { beforeAll, describe, expect, test } from 'bun:test'

import { encodeArchive } from '#core-tests/helpers/fig/archive'
import { recordsOf } from '#core-tests/helpers/fig/patch'

import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { parseFigBuffer } from '@open-pencil/fig'
import { initCodec, type NodeChange } from '@open-pencil/kiwi/fig/codec'
import { SceneGraph, type PrototypeReaction, type SceneNode } from '@open-pencil/scene-graph'
import { easingPreset } from '@open-pencil/scene-graph/variables'
import { expectDefined } from '@open-pencil/test-support/assert'

/** An interaction as a file keeps it: the fields these tests change, and the rest as they are. */
interface InteractionRecord {
  actions: ActionRecord[]
  [field: string]: unknown
}
interface ActionRecord {
  [field: string]: unknown
}

beforeAll(initCodec)

// Forevector: prototypes are model fields now; a file keeps them through open and save.

function layer(graph: SceneGraph, name: string): SceneNode {
  return expectDefined(
    [...graph.nodes.values()].find((node) => node.name === name),
    name
  )
}

/** Two screens, a button on the first that opens the second, an overlay and a scroll list. */
function prototype(): SceneGraph {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]
  graph.updateNode(page.id, {
    prototypeDevice: {
      type: 'CUSTOM',
      size: { x: 390, y: 844 },
      presetIdentifier: 'phone',
      rotation: 'NONE'
    },
    prototypeBackground: { r: 0.1, g: 0.1, b: 0.1, a: 1 }
  })
  const home = graph.createNode('FRAME', page.id, {
    name: 'Home',
    width: 390,
    height: 1200,
    overflowDirection: 'VERTICAL',
    flowStartingPoint: { name: 'Sign up', description: 'From the start', position: 'a' }
  })
  graph.createNode('FRAME', page.id, { name: 'Details', x: 500, width: 390, height: 844 })
  graph.createNode('FRAME', page.id, {
    name: 'Menu',
    x: 1000,
    width: 200,
    height: 300,
    overlaySettings: {
      position: 'BOTTOM_CENTER',
      closeOnClickOutside: true,
      background: { r: 0, g: 0, b: 0, a: 0.4 }
    }
  })
  graph.createNode('RECTANGLE', home.id, { name: 'Bar', scrollBehavior: 'FIXED' })
  const button = graph.createNode('RECTANGLE', home.id, { name: 'Button', y: 200 })
  graph.updateNode(button.id, {
    reactions: [
      {
        id: 'local',
        trigger: { type: 'ON_CLICK', delay: 0, device: 'KEYBOARD', keyCodes: [] },
        actions: [
          {
            type: 'NODE',
            navigation: 'NAVIGATE',
            destinationId: layer(graph, 'Details').id,
            transition: {
              style: 'PUSH_FROM_RIGHT',
              duration: 0.4,
              easing: easingPreset('EASE_IN'),
              matchLayers: true
            },
            preserveScrollPosition: false,
            overlayOffset: null
          }
        ]
      },
      {
        id: 'hover',
        trigger: { type: 'MOUSE_ENTER', delay: 0.2, device: 'KEYBOARD', keyCodes: [] },
        actions: [
          {
            type: 'NODE',
            navigation: 'OVERLAY',
            destinationId: layer(graph, 'Menu').id,
            transition: {
              style: 'DISSOLVE',
              duration: 0.3,
              easing: easingPreset('OUT_CUBIC'),
              matchLayers: false
            },
            preserveScrollPosition: false,
            overlayOffset: null
          }
        ]
      },
      {
        id: 'key',
        trigger: { type: 'ON_KEY_DOWN', delay: 0, device: 'KEYBOARD', keyCodes: [16, 65] },
        actions: [{ type: 'URL', url: 'https://example.com', openInNewTab: false }]
      }
    ]
  })
  graph.updateNode(layer(graph, 'Details').id, {
    reactions: [
      {
        id: 'back',
        trigger: { type: 'AFTER_TIMEOUT', delay: 1.5, device: 'KEYBOARD', keyCodes: [] },
        actions: [{ type: 'BACK' }]
      }
    ]
  })
  return graph
}

async function reopen(bytes: Uint8Array): Promise<SceneGraph> {
  return parseFigFile(bytes.slice().buffer)
}

/** The prototype fields of every layer, by name, with destinations named by layer name. */
function prototypeOf(graph: SceneGraph) {
  const nameOf = (id: string | null) => (id ? (graph.getNode(id)?.name ?? id) : null)
  return Object.fromEntries(
    [...graph.nodes.values()]
      .filter((node) => node.id !== graph.rootId)
      .map((node) => [
        node.name,
        {
          reactions: node.reactions.map((reaction) => ({
            trigger: reaction.trigger,
            actions: reaction.actions.map((action) =>
              action.type === 'NODE'
                ? { ...action, destinationId: nameOf(action.destinationId) }
                : action
            )
          })),
          flowStartingPoint: node.flowStartingPoint,
          overflowDirection: node.overflowDirection,
          scrollBehavior: node.scrollBehavior,
          overlaySettings: node.overlaySettings,
          prototypeDevice: node.prototypeDevice,
          prototypeBackground: node.prototypeBackground
        }
      ])
  )
}

const PROTOTYPE_FIELDS = [
  'prototypeInteractions',
  'prototypeStartingPoint',
  'scrollDirection',
  'scrollBehavior',
  'overlayPositionType',
  'overlayBackgroundInteraction',
  'overlayBackgroundAppearance',
  'prototypeDevice',
  'prototypeBackgroundColor'
] as const

/** Each record's prototype fields, by record name. */
function savedPrototype(bytes: Uint8Array) {
  return Object.fromEntries(
    [...recordsOf(bytes).values()].map((record) => [
      record.name,
      Object.fromEntries(
        PROTOTYPE_FIELDS.flatMap((field) =>
          record[field] === undefined ? [] : [[field, record[field]]]
        )
      )
    ])
  )
}

describe('prototype round trip', () => {
  test('a prototype saved, opened and saved again reads and writes the same', async () => {
    const source = prototype()
    const first = await exportFigFile(source)
    const opened = await reopen(first)
    expect(prototypeOf(opened)).toEqual(prototypeOf(source))
    const second = await exportFigFile(opened)
    expect(savedPrototype(second)).toEqual(savedPrototype(first))
    expect(prototypeOf(await reopen(second))).toEqual(prototypeOf(source))
  })

  test('destinations are the GUIDs of the frames they open', async () => {
    const bytes = await exportFigFile(prototype())
    const records = [...recordsOf(bytes).values()]
    const button = expectDefined(
      records.find((record) => record.name === 'Button'),
      'Button'
    )
    const details = expectDefined(
      records.find((record) => record.name === 'Details'),
      'Details'
    )
    const [click] = button.prototypeInteractions as {
      actions: { transitionNodeID: unknown; navigationType: string }[]
    }[]
    expect(click.actions[0].transitionNodeID).toEqual(details.guid)
    expect(click.actions[0].navigationType).toBe('NAVIGATE')
  })

  test('what Tomadora does not run survives an edit to the interactions beside it', async () => {
    // A Figma file: the button also sets a variable on press and plays a video on click.
    const parsed = parseFigBuffer((await exportFigFile(prototype())).slice().buffer)
    const button = expectDefined(
      parsed.nodeChanges.find((record) => record.name === 'Button'),
      'Button'
    )
    const interactions = button.prototypeInteractions as InteractionRecord[]
    const unsupported = {
      id: { sessionID: 7, localID: 1 },
      event: { interactionType: 'ON_MEDIA_END' },
      actions: [{ connectionType: 'BACK' }],
      isDeleted: false
    }
    const [navigate] = interactions[0].actions
    const clickActions = [
      { ...navigate, transitionResetScrollPosition: true },
      { connectionType: 'SET_VARIABLE', transitionResetVideoPosition: true }
    ]
    const edited: NodeChange[] = parsed.nodeChanges.map((record) =>
      record === button
        ? {
            ...record,
            prototypeInteractions: [
              { ...interactions[0], actions: clickActions, stateManagementVersion: 5 },
              ...interactions.slice(1),
              unsupported
            ]
          }
        : record
    )
    const figma = encodeArchive({ ...parsed, nodeChanges: edited })

    // Opened and saved untouched, the records stay exactly as they were.
    const untouched = await reopen(figma)
    const [clickReaction] = layer(untouched, 'Button').reactions
    expect(clickReaction.actions.map((action) => action.type)).toEqual(['NODE', 'UNSUPPORTED'])
    expect(savedPrototype(await exportFigFile(untouched)).Button).toEqual(
      savedPrototype(figma).Button
    )

    // Editing the hover interaction keeps the variable action, the fields Tomadora does not
    // model, and the interaction whose trigger it does not run.
    const graph = await reopen(figma)
    const buttonNode = layer(graph, 'Button')
    const reactions: PrototypeReaction[] = buttonNode.reactions.map((reaction) =>
      reaction.trigger.type === 'MOUSE_ENTER'
        ? { ...reaction, trigger: { ...reaction.trigger, type: 'ON_HOVER', delay: 0 } }
        : reaction
    )
    graph.updateNode(buttonNode.id, { reactions })
    const saved = (await exportFigFile(graph)).slice()
    const records = [...recordsOf(saved).values()]
    const written = expectDefined(
      records.find((record) => record.name === 'Button'),
      'Button'
    ).prototypeInteractions as InteractionRecord[]
    expect(written).toContainEqual(unsupported)
    const click = expectDefined(
      written.find((record) => record.stateManagementVersion === 5),
      'click'
    )
    expect(click.actions).toEqual(clickActions)
    const hover = expectDefined(
      written.find(
        (record) => (record.event as { interactionType: string }).interactionType === 'ON_HOVER'
      ),
      'hover'
    )
    expect(hover.event).not.toHaveProperty('transitionTimeout')
    expect(layer(await reopen(saved), 'Button').reactions.map((r) => r.trigger.type)).toEqual([
      'ON_CLICK',
      'ON_HOVER',
      'ON_KEY_DOWN'
    ])
  })

  test('a prototype no longer set is taken out of the record', async () => {
    const graph = await reopen(await exportFigFile(prototype()))
    graph.updateNode(layer(graph, 'Home').id, {
      overflowDirection: 'NONE',
      flowStartingPoint: null
    })
    graph.updateNode(layer(graph, 'Menu').id, { overlaySettings: null })
    graph.updateNode(layer(graph, 'Details').id, { reactions: [] })
    const saved = savedPrototype(await exportFigFile(graph))
    expect(saved.Home).toEqual({})
    expect(saved.Menu).toEqual({})
    expect(saved.Details).toEqual({})
  })
})
