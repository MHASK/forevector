import { afterEach, describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'
import { findStatusState, readStatusWorkflow } from '@open-pencil/scene-graph/statuses'
import { expectDefined } from '@open-pencil/test-support/assert'

import { createEditorStore, type EditorStore } from '@/app/editor/session'
import { compareSinceReady } from '@/app/forevector/handoff/compare'
import {
  CHANGED_STATE_ID,
  graphOfLayer,
  handoffKey,
  readFrameCopy,
  readHandoff,
  readyLayers,
  READY_STATE_ID
} from '@/app/forevector/handoff/record'
import { watchHandoff } from '@/app/forevector/handoff/watch'

const tabs: EditorStore[] = []
const stops: (() => void)[] = []

afterEach(() => {
  for (const stop of stops.splice(0)) stop()
  for (const tab of tabs.splice(0)) tab.dispose()
})

const APPROVER = { name: 'Ada', user: 'user-1' }
const APPROVED_AT = Date.UTC(2026, 11, 4, 10, 30)

function screen() {
  const tab = createEditorStore(new SceneGraph())
  tabs.push(tab)
  const pageId = tab.state.currentPageId
  const frame = tab.graph.createNode('FRAME', pageId, { name: 'Checkout', width: 400, height: 800 })
  const button = tab.graph.createNode('RECTANGLE', frame.id, {
    name: 'Pay',
    x: 20,
    y: 700,
    width: 120,
    height: 40
  })
  stops.push(watchHandoff(tab, { approver: () => APPROVER, now: () => APPROVED_AT }))
  return { tab, pageId, frame, button }
}

/** Lets the answer that joins the step run. */
const settled = () =>
  new Promise<void>((resolve) => {
    queueMicrotask(resolve)
  })

async function markReady(tab: EditorStore, id: string) {
  tab.setStatus([id], READY_STATE_ID)
  await settled()
}

async function edit(tab: EditorStore, run: () => void) {
  tab.recordEdit({ label: 'Edit' }, run)
  await settled()
}

describe('Ready for dev', () => {
  test('records who approved it and when, in the document', async () => {
    const { tab, frame } = screen()
    await markReady(tab, frame.id)

    const record = expectDefined(readHandoff(tab.graph.getNode(frame.id)))
    expect(record.by).toEqual(APPROVER)
    expect(record.at).toBe(APPROVED_AT)
    expect(record.key).toBe(handoffKey(tab.graph, frame.id))
    expect(tab.graph.getNode(frame.id)?.status).toBe(READY_STATE_ID)
  })

  test('an edit inside resets it to Changed since ready, and undo takes both back', async () => {
    const { tab, frame, button } = screen()
    await markReady(tab, frame.id)
    await edit(tab, () => tab.graph.updateNode(button.id, { width: 200 }))

    expect(tab.graph.getNode(frame.id)?.status).toBe(CHANGED_STATE_ID)
    // The approval stays, for Review changes to compare with.
    expect(readHandoff(tab.graph.getNode(frame.id))?.at).toBe(APPROVED_AT)

    tab.undoAction()
    expect(tab.graph.getNode(button.id)?.width).toBe(120)
    expect(tab.graph.getNode(frame.id)?.status).toBe(READY_STATE_ID)
    tab.redoAction()
    expect(tab.graph.getNode(frame.id)?.status).toBe(CHANGED_STATE_ID)
  })

  test('a layer added inside counts as an edit; moving the frame does not', async () => {
    const { tab, frame } = screen()
    await markReady(tab, frame.id)
    await edit(tab, () => tab.graph.updateNode(frame.id, { x: 900, y: 40 }))
    expect(tab.graph.getNode(frame.id)?.status).toBe(READY_STATE_ID)

    await edit(tab, () => tab.graph.createNode('TEXT', frame.id, { name: 'Note' }))
    expect(tab.graph.getNode(frame.id)?.status).toBe(CHANGED_STATE_ID)
  })

  test('a collaborator’s edit is answered on their device, not here', async () => {
    const { tab, frame, button } = screen()
    await markReady(tab, frame.id)
    tab.graph.applyPeerChangesDuring(() => tab.graph.updateNode(button.id, { width: 10 }))
    await settled()
    expect(tab.graph.getNode(frame.id)?.status).toBe(READY_STATE_ID)
  })

  test('marking it ready again approves it as it is now', async () => {
    const { tab, frame, button } = screen()
    await markReady(tab, frame.id)
    await edit(tab, () => tab.graph.updateNode(button.id, { name: 'Pay now' }))
    await markReady(tab, frame.id)

    expect(tab.graph.getNode(frame.id)?.status).toBe(READY_STATE_ID)
    expect(readHandoff(tab.graph.getNode(frame.id))?.key).toBe(handoffKey(tab.graph, frame.id))
  })

  test('another status lets the approval go', async () => {
    const { tab, frame } = screen()
    await markReady(tab, frame.id)
    tab.setStatus([frame.id], null)
    await settled()
    expect(readHandoff(tab.graph.getNode(frame.id))).toBeUndefined()
  })

  test('Changed since ready reads back in any workflow, and no menu offers it', () => {
    const graph = new SceneGraph()
    const workflow = readStatusWorkflow(graph)
    expect(findStatusState(workflow, CHANGED_STATE_ID)?.name).toBe('Changed since ready')
    expect(workflow.states.some((state) => state.id === CHANGED_STATE_ID)).toBe(false)
  })

  test('Dev Mode lists the approved layers with who and when', async () => {
    const { tab, frame, pageId } = screen()
    const section = tab.graph.createNode('SECTION', pageId, { name: 'Flow', x: 2000 })
    const inner = tab.graph.createNode('FRAME', section.id, { name: 'Done', width: 100 })
    await markReady(tab, frame.id)
    await markReady(tab, inner.id)

    expect(
      readyLayers(tab.graph).map((layer) => [layer.name, layer.changed, layer.record.by])
    ).toEqual([
      ['Checkout', false, APPROVER],
      ['Done', false, APPROVER]
    ])
  })

  test('keeps a copy of the approved layers to compare with', async () => {
    const { tab, frame, button } = screen()
    await markReady(tab, frame.id)
    await edit(tab, () => tab.graph.updateNode(button.id, { width: 300 }))

    const record = expectDefined(readHandoff(tab.graph.getNode(frame.id)))
    const copy = expectDefined(readFrameCopy(record) ?? undefined)
    const before = expectDefined(graphOfLayer(tab.graph, frame.id, copy) ?? undefined)
    expect(before.getNode(button.id)?.width).toBe(120)
    expect(before.getNode(frame.id)?.parentId).toBe(tab.graph.getNode(frame.id)?.parentId)
    expect(handoffKey(before, frame.id)).toBe(record.key)
    expect(tab.graph.getNode(button.id)?.width).toBe(300)
  })

  test('Review changes lists only what someone edited', async () => {
    const { tab, frame, button } = screen()
    await markReady(tab, frame.id)
    await edit(tab, () => tab.graph.updateNode(button.id, { width: 300 }))

    const comparison = expectDefined(compareSinceReady(tab.graph, frame.id) ?? undefined)
    expect(comparison.before?.getNode(button.id)?.width).toBe(120)
    expect(comparison.after.getNode(button.id)?.width).toBe(300)
    // The status and the approval changed on purpose; only the button shows.
    expect(comparison.pieces.map((piece) => piece.name)).toEqual(['Pay'])
    expect(comparison.pieces[0]?.properties.map((change) => change.key)).toContain('width')
  })
})
