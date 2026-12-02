/** Forevector: a canvas project's room, whose content and presence travel on channels of its own. */
import { describe, expect, test } from 'bun:test'

import { joinTestRelay, startTestRelay, textUpdate } from '#cloud-tests/helpers/relay'
import { VIEWER_PRESENCE_CHANNELS } from '#cloud/contract'

const documentId = crypto.randomUUID()
const SYNC = 'fv-canvas:sync'
const PRESENCE = 'fv-canvas:presence'

describe('a canvas room on the relay', () => {
  test('passes editors’ canvas writes to everyone, viewers too', async () => {
    const { relay } = startTestRelay()
    const editor = await joinTestRelay(relay, documentId)
    const viewer = await joinTestRelay(relay, documentId, { permission: 'view' })
    editor.send({ type: 'message', namespace: SYNC, target: null, payload: textUpdate('hero') })
    expect(viewer.messages(SYNC)).toEqual([
      expect.objectContaining({ from: editor.peerId(), namespace: SYNC })
    ])
  })

  test('drops a viewer’s canvas writes but passes their pointer', async () => {
    const { relay } = startTestRelay()
    const editor = await joinTestRelay(relay, documentId)
    const viewer = await joinTestRelay(relay, documentId, { permission: 'view' })
    expect(VIEWER_PRESENCE_CHANNELS).toContain(PRESENCE)
    viewer.send({ type: 'message', namespace: SYNC, target: null, payload: textUpdate('vandal') })
    viewer.send({
      type: 'message',
      namespace: SYNC,
      target: editor.peerId() ?? null,
      payload: textUpdate('vandal')
    })
    viewer.send({
      type: 'message',
      namespace: PRESENCE,
      target: null,
      payload: new TextEncoder().encode('{"x":1,"y":2}')
    })
    expect(editor.messages(SYNC)).toEqual([])
    expect(editor.messages(PRESENCE)).toEqual([
      expect.objectContaining({ from: viewer.peerId(), namespace: PRESENCE })
    ])
  })
})
