import { describe, expect, test } from 'bun:test'

import { effectScope, nextTick, ref } from 'vue'

import {
  currentHomeWorkspace,
  homeWorkspaceLocation,
  switcherEntries,
  THIS_DEVICE,
  useHomeWorkspace,
  type SwitcherLocation,
  type SwitcherWorkspace
} from '@/app/forevector/home/workspace'

const ACME = { id: 'acme', name: 'Acme' }
const NORTHWIND = { id: 'northwind', name: 'Northwind' }
const GALLERY = { id: 'gallery', name: 'Community', public: true }
const MINE = [ACME, NORTHWIND]

describe('the workspace switcher', () => {
  test('lists the person’s own workspaces, then this device', () => {
    const entries = switcherEntries([ACME, GALLERY, NORTHWIND])
    expect(entries.map((entry) => entry.id)).toEqual([ACME.id, NORTHWIND.id, THIS_DEVICE])
    expect(entries.at(-1)?.kind).toBe('device')
  })

  test('lists this device alone while signed out', () => {
    expect(switcherEntries([]).map((entry) => entry.kind)).toEqual(['device'])
  })
})

describe('the workspace Home’s sidebar shows', () => {
  test('is the one picked in the switcher, whose places and teams it shows', () => {
    expect(currentHomeWorkspace(homeWorkspaceLocation(NORTHWIND.id), MINE, ACME.id)).toBe(
      NORTHWIND.id
    )
    expect(currentHomeWorkspace(homeWorkspaceLocation(ACME.id), MINE, NORTHWIND.id)).toBe(ACME.id)
  })

  test('is this device once picked, which opens this device’s drafts', () => {
    const drafts = homeWorkspaceLocation(THIS_DEVICE)
    expect(drafts.kind).toBe('drafts')
    expect(currentHomeWorkspace(drafts, MINE, NORTHWIND.id)).toBe(THIS_DEVICE)
  })

  test('stays on the one picked while Home shows its other places', () => {
    const elsewhere: SwitcherLocation[] = [
      { kind: 'recent' },
      { kind: 'reviews' },
      { kind: 'resources' },
      { kind: 'trash' },
      { kind: 'workspace', id: GALLERY.id }
    ]
    for (const location of elsewhere) {
      expect(currentHomeWorkspace(location, [...MINE, GALLERY], NORTHWIND.id)).toBe(NORTHWIND.id)
      expect(currentHomeWorkspace(location, [...MINE, GALLERY], THIS_DEVICE)).toBe(THIS_DEVICE)
    }
  })

  test('is the person’s first workspace when the one picked is gone', () => {
    expect(currentHomeWorkspace({ kind: 'recent' }, MINE, 'deleted')).toBe(ACME.id)
    expect(currentHomeWorkspace({ kind: 'recent' }, MINE, null)).toBe(ACME.id)
  })

  test('is this device while the person has no workspace of their own', () => {
    expect(currentHomeWorkspace({ kind: 'recent' }, [], NORTHWIND.id)).toBe(THIS_DEVICE)
    expect(currentHomeWorkspace({ kind: 'workspace', id: GALLERY.id }, [GALLERY], null)).toBe(
      THIS_DEVICE
    )
  })

  test('keeps the pick through a sign-out and back', async () => {
    const location = ref<SwitcherLocation>(homeWorkspaceLocation(NORTHWIND.id))
    const workspaces = ref<SwitcherWorkspace[]>(MINE)
    const scope = effectScope()
    const sidebar = scope.run(() =>
      useHomeWorkspace(() => ({ location: location.value, workspaces: workspaces.value }))
    )
    try {
      expect(sidebar?.current.value).toBe(NORTHWIND.id)
      await nextTick()
      location.value = { kind: 'recent' }
      workspaces.value = []
      await nextTick()
      expect(sidebar?.current.value).toBe(THIS_DEVICE)
      workspaces.value = MINE
      await nextTick()
      expect(sidebar?.current.value).toBe(NORTHWIND.id)
    } finally {
      scope.stop()
    }
  })
})
