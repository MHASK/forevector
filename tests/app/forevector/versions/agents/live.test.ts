import { afterEach, describe, expect, test } from 'bun:test'

import { createEditor, type DocumentChange } from '@open-pencil/core'
import { expectDefined } from '@open-pencil/test-support/assert'

import { isAutomationUndoLabel } from '@/app/automation/execution/editor'
import { liveConflicts } from '@/app/forevector/versions/agents/live/revert'
import {
  beginLive,
  forgetLive,
  liveRunIn,
  noteAgentEdit,
  revertLiveRun
} from '@/app/forevector/versions/agents/live/session'

const TASK = 'task-1'

function setup() {
  const editor = createEditor()
  const pageId = editor.state.currentPageId
  const graph = editor.graph
  const frame = graph.createNode('FRAME', pageId, { name: 'Onboarding', width: 400, height: 300 })
  const title = graph.createNode('TEXT', frame.id, { name: 'Title', text: 'Hello' })
  const button = graph.createNode('RECTANGLE', frame.id, { name: 'Button', opacity: 1 })
  const note = graph.createNode('TEXT', frame.id, { name: 'Note', text: 'Later' })
  editor.undo.clear()
  const session = beginLive({
    taskId: TASK,
    runId: 'run-1',
    editor,
    agent: 'Claude',
    title: 'Make it dark'
  })
  /** Runs `edit` as one agent call, as the editor's tool runner does. */
  const agent = (label: string, edit: () => void) => {
    const before = editor.undo.peekUndo()
    let change: DocumentChange | null = null
    editor.recordEdit({ label: `AI: ${label}`, onRecorded: (c) => (change = c) }, edit)
    noteAgentEdit(editor, expectDefined(change), before)
  }
  const person = (edit: () => void) => editor.recordEdit({ label: 'Edit' }, edit)
  return { editor, graph, pageId, frame, title, button, note, session, agent, person }
}

afterEach(() => forgetLive(TASK))

describe('a Live run', () => {
  test('names its undo steps after the run and logs what it touched', () => {
    const { editor, graph, frame, button, note, session, agent } = setup()
    agent('set_opacity', () => graph.updateNode(button.id, { opacity: 0.4 }))
    expect(editor.undo.peekUndo()?.label).toBe('Claude · Make it dark')
    agent('create', () => graph.createNode('RECTANGLE', frame.id, { name: 'Badge' }))
    agent('delete', () => graph.deleteNode(note.id))
    const pieces = session.log.topPieces()
    expect(pieces.map((piece) => [piece.name, piece.op])).toEqual([
      ['Button', 'updated'],
      ['Badge', 'created'],
      ['Note', 'deleted']
    ])
    expect(pieces.every((piece) => piece.frameId === frame.id)).toBe(true)
    expect(liveRunIn(editor)).toBe(session)
  })

  test('its steps are an agent’s to undo through automation, while its log is kept', () => {
    const { editor, graph, button, agent, person } = setup()
    agent('set_opacity', () => graph.updateNode(button.id, { opacity: 0.4 }))
    expect(isAutomationUndoLabel(editor.undo.peekUndo()?.label ?? null)).toBe(true)
    person(() => graph.updateNode(button.id, { opacity: 0.6 }))
    expect(isAutomationUndoLabel(editor.undo.peekUndo()?.label ?? null)).toBe(false)
    forgetLive(TASK)
    expect(isAutomationUndoLabel('Claude · Make it dark')).toBe(false)
  })

  test('undo run takes every piece back as one step', () => {
    const { editor, graph, frame, button, note, session, agent } = setup()
    const order = [...expectDefined(graph.getNode(frame.id)).childIds]
    agent('set_opacity', () => graph.updateNode(button.id, { opacity: 0.4, name: 'CTA' }))
    agent('set_opacity', () => graph.updateNode(button.id, { cornerRadius: 8 }))
    agent('create', () => graph.createNode('RECTANGLE', frame.id, { name: 'Badge' }))
    agent('delete', () => graph.deleteNode(note.id))

    const result = revertLiveRun(session, null, { label: 'Undo Claude’s run' })
    expect(result.refused).toEqual([])
    const back = expectDefined(graph.getNode(button.id))
    expect([back.opacity, back.name, back.cornerRadius]).toEqual([1, 'Button', 0])
    expect(graph.getNode(note.id)?.name).toBe('Note')
    expect(expectDefined(graph.getNode(frame.id)).childIds).toEqual(order)
    expect(session.log.pieces.size).toBe(0)
    expect(editor.undo.peekUndo()?.label).toBe('Undo Claude’s run')

    editor.undo.undo()
    expect(graph.getNode(button.id)?.opacity).toBe(0.4)
    expect(graph.getNode(note.id)).toBeUndefined()
  })

  test('one piece goes back alone', () => {
    const { graph, button, note, session, agent } = setup()
    agent('set_opacity', () => graph.updateNode(button.id, { opacity: 0.4 }))
    agent('delete', () => graph.deleteNode(note.id))
    revertLiveRun(session, [note.id], { label: 'Bring back Note' })
    expect(graph.getNode(note.id)).toBeDefined()
    expect(graph.getNode(button.id)?.opacity).toBe(0.4)
    expect(session.log.touched).toEqual([button.id])
  })

  test('a person’s later edit of the same property is found, and kept unless overwritten', () => {
    const { graph, button, title, session, agent, person } = setup()
    agent('restyle', () => graph.updateNode(button.id, { opacity: 0.4, cornerRadius: 8 }))
    agent('retitle', () => graph.updateNode(title.id, { name: 'Heading' }))
    person(() => graph.updateNode(button.id, { opacity: 0.8 }))
    // A property the run never touched is the person's alone.
    person(() => graph.updateNode(title.id, { visible: false }))

    const ids = session.log.touched
    expect(liveConflicts(graph, session.log, ids)).toEqual([
      { id: button.id, name: 'Button', fields: ['opacity'] }
    ])

    revertLiveRun(session, [button.id], { label: 'Revert', conflicts: 'keep' })
    const kept = expectDefined(graph.getNode(button.id))
    expect([kept.opacity, kept.cornerRadius]).toEqual([0.8, 0])

    revertLiveRun(session, [title.id], { label: 'Revert' })
    const titled = expectDefined(graph.getNode(title.id))
    expect([titled.name, titled.visible]).toEqual(['Title', false])
  })

  test('overwriting takes the person’s later edit back too', () => {
    const { graph, button, session, agent, person } = setup()
    agent('restyle', () => graph.updateNode(button.id, { opacity: 0.4 }))
    person(() => graph.updateNode(button.id, { opacity: 0.8 }))
    revertLiveRun(session, null, { label: 'Revert', conflicts: 'overwrite' })
    expect(graph.getNode(button.id)?.opacity).toBe(1)
  })

  test('what the run made and removed again leaves nothing to take back', () => {
    const { graph, frame, session, agent } = setup()
    let id = ''
    agent('create', () => {
      id = graph.createNode('RECTANGLE', frame.id, { name: 'Tmp' }).id
    })
    agent('delete', () => graph.deleteNode(id))
    expect(session.log.pieces.size).toBe(0)
  })

  test('a made frame goes back with what was made inside it, as one piece', () => {
    const { graph, pageId, session, agent } = setup()
    let outer = ''
    agent('create', () => {
      outer = graph.createNode('FRAME', pageId, { name: 'Dark' }).id
      graph.createNode('RECTANGLE', outer, { name: 'Bg' })
    })
    expect(session.log.topPieces().map((piece) => piece.name)).toEqual(['Dark'])
    revertLiveRun(session, [outer], { label: 'Revert' })
    expect(graph.getNode(outer)).toBeUndefined()
    expect(session.log.pieces.size).toBe(0)
  })

  test('edits are logged only while the run is going', () => {
    const { editor, graph, button, session, agent } = setup()
    session.active = false
    agent('set_opacity', () => graph.updateNode(button.id, { opacity: 0.4 }))
    expect(session.log.pieces.size).toBe(0)
    expect(editor.undo.peekUndo()?.label).toBe('AI: set_opacity')
  })
})
