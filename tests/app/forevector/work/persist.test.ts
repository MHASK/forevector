import 'fake-indexeddb/auto'
import { describe, expect, test } from 'bun:test'

import { DEVICE_SPACE, projectSpaceId } from '@/app/forevector/work/model'
import { createSyncedWorkStore } from '@/app/forevector/work/store'

import { fakeWorkServer, project, SERVER_ID } from '#tests/helpers/work/server'

function webp(): Uint8Array {
  const bytes = new Uint8Array(32).fill(7)
  bytes.set(new TextEncoder().encode('RIFF'), 0)
  bytes.set(new TextEncoder().encode('WEBP'), 8)
  return bytes
}

describe('a space kept on this device', () => {
  test('opens again after a reload with what was written', async () => {
    const before = createSyncedWorkStore({ device: 'laptop', persist: true })
    await before.ready
    const file = { key: 'file:/designs/logo.op', space: DEVICE_SPACE }
    await before.setStage([file], 'in-review')
    await before.setPreview(file, webp())
    const task = await before.createTask({
      space: DEVICE_SPACE,
      title: 'Icons',
      description: 'Outline set'
    })
    await before.close()

    const after = createSyncedWorkStore({ device: 'laptop', persist: true })
    await after.ready
    const entry = after.snapshot.value.files.get(file.key)
    expect(entry?.stage?.id).toBe('in-review')
    expect(after.preview(entry?.previewHash ?? '')).toEqual(webp())
    expect(after.snapshot.value.tasks.get(task.id)).toMatchObject({
      handle: 'ME-1',
      description: 'Outline set'
    })
    await after.close()
  })

  test('a project space opens from the device copy while the server is out of reach', async () => {
    const server = fakeWorkServer()
    server.setReachable(false)
    const logos = projectSpaceId(SERVER_ID, 'project-logos')
    const open = () =>
      createSyncedWorkStore({
        device: 'laptop',
        persist: true,
        link: server.link('ada', [project('Logos')]),
        user: () => 'ada'
      })
    const before = open()
    await before.ready
    await before.setStage([{ key: 'doc-1', space: logos }], 'done')
    await before.close()

    const after = open()
    await after.ready
    expect(after.snapshot.value.files.get('doc-1')).toMatchObject({
      space: logos,
      stage: { id: 'done', by: 'ada' }
    })
    // What waited offline reaches the server once it answers.
    server.setReachable(true)
    await after.refresh()
    expect(server.space('project-logos').getMap('fileStages').has('doc-1')).toBe(true)
    await after.close()
  })
})
