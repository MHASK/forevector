import { describe, expect, test } from 'bun:test'

import {
  SceneGraph,
  type PrototypeReaction,
  type PrototypeTransition
} from '@open-pencil/scene-graph'
import { easingPreset } from '@open-pencil/scene-graph/variables'

import { newReaction, nodeAction } from '@/app/forevector/prototype/model'
import { answering, hitPath } from '@/app/forevector/prototype/player/hit'
import { scrollContainers, scrollOffsets } from '@/app/forevector/prototype/player/layout'
import { playerStart } from '@/app/forevector/prototype/player/open'
import { runReaction, type RunContext } from '@/app/forevector/prototype/player/run'
import { playerLayout, playerScene, type PlayerView } from '@/app/forevector/prototype/player/scene'
import {
  back,
  restart,
  scrollBy,
  settle,
  startPlayer,
  type PlayerState
} from '@/app/forevector/prototype/player/state'

const LINEAR: PrototypeTransition = {
  style: 'PUSH_FROM_RIGHT',
  duration: 1,
  easing: easingPreset('LINEAR'),
  matchLayers: false
}

/** A phone app: a long scrolling home with a fixed bar and a button, details, and a menu. */
function app() {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]
  const home = graph.createNode('FRAME', page.id, { name: 'Home', width: 400, height: 1000 })
  const details = graph.createNode('FRAME', page.id, {
    name: 'Details',
    x: 500,
    width: 400,
    height: 800
  })
  const menu = graph.createNode('FRAME', page.id, {
    name: 'Menu',
    x: 1000,
    width: 200,
    height: 100,
    overlaySettings: { position: 'BOTTOM_CENTER', closeOnClickOutside: true, background: null }
  })
  const bar = graph.createNode('RECTANGLE', home.id, {
    name: 'Bar',
    width: 400,
    height: 60,
    scrollBehavior: 'FIXED'
  })
  const card = graph.createNode('FRAME', home.id, {
    name: 'Card',
    y: 100,
    width: 400,
    height: 200
  })
  const button = graph.createNode('RECTANGLE', card.id, {
    name: 'Button',
    x: 20,
    y: 20,
    width: 100,
    height: 40
  })
  const footer = graph.createNode('RECTANGLE', home.id, { name: 'Footer', y: 900, height: 100 })
  return { graph, page, home, details, menu, bar, card, button, footer }
}

const VIEW: PlayerView = {
  viewport: { x: 1200, y: 1000 },
  bottomRoom: 0,
  device: { type: 'CUSTOM', size: { x: 400, y: 800 }, presetIdentifier: '', rotation: 'NONE' },
  background: null
}

function run(
  graph: SceneGraph,
  state: PlayerState,
  reaction: PrototypeReaction,
  layerId: string,
  now = 0,
  opened: string[] = []
) {
  const layout = playerLayout(graph, state, VIEW, now)
  if (!layout) throw new Error('no layout')
  const context: RunContext = { graph, layout, now, openLink: (url) => opened.push(url) }
  return runReaction(context, state, reaction, {
    layerId,
    path: [state.frameId, layerId],
    depth: 1,
    rootId: state.frameId
  })
}

describe('prototype player', () => {
  test('starts from the selection’s frame, else the first flow, else the first frame', () => {
    const { graph, page, home, details, button } = app()
    expect(playerStart(graph, page.id, [button.id])).toBe(home.id)
    expect(playerStart(graph, page.id, [])).toBe(home.id)
    graph.updateNode(details.id, {
      flowStartingPoint: { name: 'Flow', description: '', position: 'a' }
    })
    expect(playerStart(graph, page.id, [])).toBe(details.id)
  })

  test('navigates with its transition, and Back plays it backwards to where it was', () => {
    const { graph, page, home, details, button } = app()
    const reaction = newReaction(details.id)
    const animated = {
      ...reaction,
      actions: [{ ...nodeAction('NAVIGATE', details.id), transition: LINEAR }]
    }
    let state = run(graph, startPlayer(page.id, home.id), animated, button.id)
    expect(state.frameId).toBe(details.id)
    // Half way, both frames are drawn, the new one half in from the right.
    const half = playerScene(graph, state, VIEW, 0.5)
    expect(half.slides.map((slide) => slide.id)).toEqual([home.id, details.id])
    expect(half.slides[1].frame.x).toBeCloseTo(0.5)
    state = settle(state, 2)
    expect(state.move).toBeNull()
    state = back(state, 3)
    expect(state.frameId).toBe(home.id)
    expect(state.move?.reverse).toBe(true)
    expect(restart(state).history).toEqual([])
  })

  test('a long frame scrolls in the device, its fixed bar staying put', () => {
    const { graph, page, home, bar, card, footer } = app()
    const containers = scrollContainers(graph, home.id, { x: 400, y: 800 })
    expect(containers.get(home.id)?.max).toEqual({ x: 0, y: 200 })
    let state = startPlayer(page.id, home.id)
    state = scrollBy(state, home.id, { x: 0, y: 500 }, { x: 0, y: 200 }, 0)
    const offsets = scrollOffsets(graph, state, containers, 0)
    expect(offsets.get(card.id)).toEqual({ x: 0, y: -200 })
    expect(offsets.get(footer.id)).toEqual({ x: 0, y: -200 })
    expect(offsets.has(bar.id)).toBe(false)
  })

  test('a press goes to the deepest layer under it and up to the one with an interaction', () => {
    const { graph, page, home, details, card, button } = app()
    graph.updateNode(card.id, { reactions: [newReaction(details.id)] })
    const state = startPlayer(page.id, home.id)
    const path = hitPath(graph, home.id, { x: 30, y: 130 }, new Map(), state.variants)
    expect(path).toEqual([home.id, card.id, button.id])
    expect(answering(graph, path, 'ON_CLICK')?.layerId).toBe(card.id)
    expect(answering(graph, path, 'ON_DRAG')).toBeNull()
    // Scrolled down 100, the same point falls lower in the frame.
    const scrolled = hitPath(
      graph,
      home.id,
      { x: 30, y: 30 },
      new Map([[card.id, { x: 0, y: -100 }]]),
      state.variants
    )
    expect(scrolled).toEqual([home.id, card.id, button.id])
  })

  test('an overlay opens where its frame says, and closes', () => {
    const { graph, page, home, menu, button } = app()
    let state = run(
      graph,
      startPlayer(page.id, home.id),
      { ...newReaction(), actions: [nodeAction('OVERLAY', menu.id)] },
      button.id
    )
    expect(state.overlays).toHaveLength(1)
    expect(state.overlays[0].at).toEqual({ x: 100, y: 700 })
    expect(playerScene(graph, state, VIEW, 0).slides.map((slide) => slide.id)).toEqual([
      home.id,
      menu.id
    ])
    state = run(graph, state, { ...newReaction(), actions: [{ type: 'CLOSE' }] }, button.id)
    expect(state.overlays).toHaveLength(0)
  })

  test('Scroll to brings a layer to the top of the frame that scrolls it', () => {
    const { graph, page, home, footer, button } = app()
    const state = run(
      graph,
      startPlayer(page.id, home.id),
      { ...newReaction(), actions: [nodeAction('SCROLL_TO', footer.id)] },
      button.id
    )
    // As far as the frame scrolls: the footer's top is past the end.
    expect(state.scroll.get(home.id)).toEqual({ x: 0, y: 200 })
  })

  test('a link is handed on; Change to shows the variant in the instance’s place', () => {
    const { graph, page, home } = app()
    const set = graph.createNode('COMPONENT_SET', page.id, { name: 'Toggle', x: 2000 })
    const off = graph.createNode('COMPONENT', set.id, { name: 'Off', width: 40, height: 20 })
    const on = graph.createNode('COMPONENT', set.id, { name: 'On', width: 40, height: 20 })
    const instance = graph.createInstance(off.id, home.id, { x: 10, y: 600 })
    if (!instance) throw new Error('no instance')
    const opened: string[] = []
    let state = startPlayer(page.id, home.id)
    state = run(
      graph,
      state,
      {
        ...newReaction(),
        actions: [{ type: 'URL', url: 'https://example.com', openInNewTab: true }]
      },
      instance.id,
      0,
      opened
    )
    expect(opened).toEqual(['https://example.com'])
    state = run(
      graph,
      state,
      { ...newReaction(), actions: [nodeAction('CHANGE_TO', on.id)] },
      instance.id
    )
    expect(state.variants.get(instance.id)).toBe(on.id)
    const scene = playerScene(graph, state, VIEW, 0)
    expect(scene.layers.get(instance.id)?.opacity).toBe(0)
    expect(scene.slides.some((slide) => slide.id === on.id)).toBe(true)
  })

  test('Smart animate moves the layers both frames name alike', () => {
    const { graph, page, home, details } = app()
    const a = graph.createNode('RECTANGLE', home.id, {
      name: 'Dot',
      x: 0,
      y: 0,
      width: 10,
      height: 10
    })
    const b = graph.createNode('RECTANGLE', details.id, {
      name: 'Dot',
      x: 100,
      y: 0,
      width: 30,
      height: 10
    })
    const reaction = {
      ...newReaction(),
      actions: [
        {
          ...nodeAction('NAVIGATE', details.id),
          transition: { ...LINEAR, style: 'SMART_ANIMATE' as const }
        }
      ]
    }
    const state = run(graph, startPlayer(page.id, home.id), reaction, a.id)
    const scene = playerScene(graph, state, VIEW, 0.5)
    expect(scene.motion?.get(b.id)?.transform.x).toBeCloseTo(-50)
    expect(scene.motion?.get(b.id)?.fields.width).toBeCloseTo(20)
    expect(scene.layers.get(a.id)?.opacity).toBe(0)
  })
})
