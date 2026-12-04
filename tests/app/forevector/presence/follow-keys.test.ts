import 'fake-indexeddb/auto'
import { afterEach, describe, expect, test } from 'bun:test'

import { createEditorStore } from '@/app/editor/session/create'
import { followShortcuts, stopFollowingByKey } from '@/app/forevector/presence/follow-keys'
import { presenceOf } from '@/app/presence/registry'

const stores: ReturnType<typeof createEditorStore>[] = []
afterEach(() => {
  for (const store of stores.splice(0)) store.dispose()
})

function setup() {
  const store = createEditorStore()
  stores.push(store)
  return store
}

describe('Escape while following', () => {
  test('stops following and takes the key', () => {
    const store = setup()
    presenceOf(store).following.value = { kind: 'person', clientId: 7 }
    expect(stopFollowingByKey(store)).toBe(true)
    expect(presenceOf(store).following.value).toBeNull()
  })

  test('lets the key through to the canvas when nobody is followed', () => {
    const store = setup()
    expect(stopFollowingByKey(store)).toBe(false)
    expect(stopFollowingByKey(null)).toBe(false)
  })

  test('is an Escape shortcut that viewers have too', () => {
    expect(followShortcuts()).toMatchObject([{ id: 'stop-following', keys: 'Escape', view: true }])
  })
})
