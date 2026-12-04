import { describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'

import {
  changeActionKind,
  changeAnimation,
  changeTrigger,
  destinationsFor,
  flowsOn,
  newReaction,
  nextFlowPosition,
  removeAction,
  topLevelFrameOf,
  variantsOf
} from '@/app/forevector/prototype/model'

function screens() {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]
  const home = graph.createNode('FRAME', page.id, { name: 'Home', width: 390, height: 844 })
  const details = graph.createNode('FRAME', page.id, { name: 'Details', x: 500, width: 390 })
  const section = graph.createNode('SECTION', page.id, { name: 'More', x: 1000 })
  const settings = graph.createNode('FRAME', section.id, { name: 'Settings' })
  const button = graph.createNode('RECTANGLE', home.id, { name: 'Button' })
  return { graph, page, home, details, settings, button }
}

describe('prototype model', () => {
  test('a trigger turned into another keeps a delay only where both wait', () => {
    const delayed = changeTrigger(newReaction().trigger, 'AFTER_TIMEOUT')
    expect(delayed.delay).toBeGreaterThan(0)
    expect(changeTrigger({ ...delayed, delay: 2 }, 'MOUSE_ENTER').delay).toBe(2)
    expect(changeTrigger({ ...delayed, delay: 2 }, 'ON_CLICK').delay).toBe(0)
    const keyed = changeTrigger({ ...delayed, keyCodes: [65] }, 'ON_KEY_DOWN')
    expect(keyed.keyCodes).toEqual([65])
    expect(changeTrigger(keyed, 'ON_CLICK').keyCodes).toEqual([])
  })

  test('an action keeps its destination among frames, and loses it for another kind of target', () => {
    const navigate = newReaction('frame').actions[0]
    const overlay = changeActionKind(navigate, 'OVERLAY')
    expect(overlay).toMatchObject({ type: 'NODE', navigation: 'OVERLAY', destinationId: 'frame' })
    expect(changeActionKind(overlay, 'SCROLL_TO')).toMatchObject({ destinationId: null })
    expect(changeActionKind(overlay, 'BACK')).toEqual({ type: 'BACK' })
    expect(changeActionKind(navigate, 'URL')).toMatchObject({ type: 'URL', url: '' })
  })

  test('an animation keeps its direction, timing and easing across kinds; Instant is none', () => {
    const push = changeAnimation(null, 'PUSH')
    expect(push?.style).toMatch(/^PUSH_/)
    const slid = changeAnimation(
      push && { ...push, duration: 0.6, style: 'PUSH_FROM_TOP' },
      'SLIDE_IN'
    )
    expect(slid).toMatchObject({ style: 'SLIDE_FROM_TOP', duration: 0.6 })
    expect(changeAnimation(slid, 'SMART_ANIMATE')?.style).toBe('SMART_ANIMATE')
    expect(changeAnimation(slid, 'INSTANT')).toBeNull()
  })

  test('removing an interaction’s last action removes the interaction', () => {
    const first = newReaction('a')
    const second: typeof first = {
      ...newReaction('b'),
      actions: [...newReaction('b').actions, { type: 'BACK' }]
    }
    const once = removeAction([first, second], second.id, 1)
    expect(once.map((reaction) => reaction.actions.length)).toEqual([1, 1])
    expect(removeAction(once, first.id, 0).map((reaction) => reaction.id)).toEqual([second.id])
  })

  test('frames on the page and in its sections are destinations; layers of the frame are scroll targets', () => {
    const { graph, home, details, settings, button } = screens()
    const frames = destinationsFor(graph, button, 'NAVIGATE').map((node) => node.name)
    expect(frames).toEqual([home.name, details.name, settings.name])
    expect(destinationsFor(graph, button, 'SCROLL_TO').map((node) => node.id)).toEqual([button.id])
    expect(topLevelFrameOf(graph, button.id)?.id).toBe(home.id)
    expect(topLevelFrameOf(graph, settings.id)?.id).toBe(settings.id)
  })

  test('an instance changes to the other variants of its set', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const set = graph.createNode('COMPONENT_SET', page.id, { name: 'Button' })
    const idle = graph.createNode('COMPONENT', set.id, { name: 'State=Idle' })
    const hover = graph.createNode('COMPONENT', set.id, { name: 'State=Hover' })
    const instance = graph.createInstance(idle.id, page.id)
    expect(instance).toBeDefined()
    if (!instance) return
    expect(variantsOf(graph, instance).map((node) => node.id)).toEqual([idle.id, hover.id])
  })

  test('flows list in the order their keys sort, a new one after the last', () => {
    const { graph, page, home, details } = screens()
    graph.updateNode(details.id, {
      flowStartingPoint: { name: 'B', description: '', position: 'a' }
    })
    graph.updateNode(home.id, {
      flowStartingPoint: { name: 'A', description: '', position: nextFlowPosition(['a']) }
    })
    expect(flowsOn(graph, page.id).map((frame) => frame.flowStartingPoint?.name)).toEqual([
      'B',
      'A'
    ])
  })
})
