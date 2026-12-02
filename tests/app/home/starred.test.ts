import { describe, expect, test } from 'bun:test'

import type { StarredItem } from '@open-pencil/cloud/contract'

import type { RecentCanvas } from '@/app/forevector/canvas/recents'
import type { RecentsItem } from '@/app/forevector/home-recents'
import {
  mergeStarred,
  recentStar,
  starredKind,
  toggledStars,
  type LocalStar
} from '@/app/forevector/starred/items'

const CLOUD = { providerId: 'openpencil-cloud', serverId: 'server-1' }

function fileItem(document: Extract<RecentsItem, { source: 'file' }>['document']): RecentsItem {
  return {
    source: 'file',
    document,
    key: `file:${document.id}`,
    name: document.name,
    at: document.updatedAt,
    kind: 'design',
    location: 'Drafts'
  }
}

const canvas: RecentCanvas = {
  id: 'url:sample',
  name: 'Sample',
  viewedAt: '2026-12-01T00:00:00Z',
  place: { kind: 'url', base: '/sample' }
}

describe('recentStar', () => {
  test('a file of the team server Home shows is starred there', () => {
    const item = fileItem({
      id: 'storage:1',
      kind: 'storage',
      providerId: 'openpencil-cloud',
      profileId: 'server-1',
      containerId: 'workspace-1',
      documentId: 'doc-1',
      name: 'Team file',
      updatedAt: '2026-12-01T00:00:00Z'
    })
    expect(recentStar(item, CLOUD)).toEqual({
      source: 'cloud',
      target: { type: 'document', id: 'doc-1' }
    })
  })

  test('a file of another server, or signed out, is starred on this device', () => {
    const item = fileItem({
      id: 'storage:2',
      kind: 'storage',
      providerId: 'openpencil-cloud',
      profileId: 'server-2',
      documentId: 'doc-2',
      name: 'Elsewhere',
      updatedAt: '2026-12-01T00:00:00Z'
    })
    expect(recentStar(item, CLOUD)?.source).toBe('local')
    expect(recentStar(item, { ...CLOUD, serverId: null })?.source).toBe('local')
  })

  test('a file by path keeps what opens it again', () => {
    const document = {
      id: 'local:/a.fig',
      kind: 'local' as const,
      path: '/a.fig',
      name: 'a',
      updatedAt: '2026-12-01T00:00:00Z'
    }
    expect(recentStar(fileItem(document), CLOUD)).toEqual({
      source: 'local',
      star: { type: 'file', id: 'local:/a.fig', name: 'a', kind: 'design', document }
    })
  })

  test('handles and canvases are starred on this device; unsaved copies have no star', () => {
    const handle: RecentsItem = {
      source: 'handle',
      file: { id: 'file:1', name: 'Picked', viewedAt: '2026-12-01T00:00:00Z', kind: 'design' },
      key: 'handle:file:1',
      name: 'Picked',
      at: '2026-12-01T00:00:00Z',
      kind: 'design',
      location: 'Drafts'
    }
    expect(recentStar(handle, CLOUD)).toEqual({
      source: 'local',
      star: { type: 'handle', id: 'file:1', name: 'Picked', kind: 'design' }
    })
    const project: RecentsItem = {
      source: 'canvas',
      canvas,
      key: 'canvas:url:sample',
      name: 'Sample',
      at: canvas.viewedAt,
      location: 'This device'
    }
    expect(recentStar(project, CLOUD)).toEqual({
      source: 'local',
      star: { type: 'canvas', id: 'url:sample', name: 'Sample', canvas }
    })
    const unsaved: RecentsItem = {
      source: 'unsaved',
      snapshot: {
        id: 'snapshot-1',
        sessionId: 'session-1',
        documentName: 'Untitled',
        updatedAt: '2026-12-01T00:00:00Z',
        byteLength: 1,
        formatVersion: 1,
        crashed: false
      },
      key: 'unsaved:snapshot-1',
      name: 'Untitled',
      at: '2026-12-01T00:00:00Z',
      location: 'This device'
    }
    expect(recentStar(unsaved, CLOUD)).toBeNull()
  })
})

describe('starred list', () => {
  const local: LocalStar = {
    type: 'canvas',
    id: 'url:sample',
    name: 'Sample',
    starredAt: '2026-12-02T00:00:00Z',
    canvas
  }
  const cloud: StarredItem[] = [
    {
      type: 'project',
      id: 'project-1',
      workspaceId: 'workspace-1',
      teamId: 'team-1',
      name: 'Website',
      updatedAt: '2026-11-01T00:00:00Z',
      starredAt: '2026-12-03T00:00:00Z'
    },
    {
      type: 'document',
      id: 'doc-1',
      workspaceId: 'workspace-1',
      name: 'Logo',
      kind: 'design',
      projectId: null,
      updatedAt: '2026-11-01T00:00:00Z',
      starredAt: '2026-12-01T00:00:00Z'
    }
  ]

  test('both lists in one, newest star first', () => {
    const merged = mergeStarred({ serverId: 'server-1', items: cloud }, [local])
    expect(merged.map((entry) => entry.item.name)).toEqual(['Website', 'Sample', 'Logo'])
    expect(merged.map(starredKind)).toEqual(['folder', 'canvas', 'design'])
    expect(mergeStarred(null, [local])).toHaveLength(1)
  })

  test('starring twice takes the star off, and others keep their order', () => {
    const { starredAt: _, ...star } = local
    const other: LocalStar = { ...local, id: 'url:other', name: 'Other' }
    const on = toggledStars([other], star, '2026-12-04T00:00:00Z')
    expect(on.map((entry) => entry.id)).toEqual(['url:sample', 'url:other'])
    expect(on[0]?.starredAt).toBe('2026-12-04T00:00:00Z')
    expect(toggledStars(on, star, '2026-12-05T00:00:00Z')).toEqual([other])
  })
})
