import { describe, expect, test } from 'bun:test'

import type { FileEntry, Space, WorkSnapshot } from '@/app/forevector/work/types'
import {
  ALL_PROJECTS,
  boardProject,
  filterRows,
  filterUntouched,
  joinWork,
  memberColor,
  MEMBER_COLORS,
  mergeHomeFiles,
  projectsOf,
  rowFocusTarget,
  sortRows,
  stageStep,
  startingFilter,
  toggled,
  writable,
  type HomeFile,
  type HomeRow
} from '@/app/home/files/model'
import { ageLabel } from '@/app/home/files/time'

const DESIGN = { id: 'p-design', name: 'Design' }
const SITE = { id: 'p-site', name: 'Site' }

function file(id: string, overrides: Partial<HomeFile<null>> = {}): HomeFile<null> {
  return {
    id,
    name: id,
    ref: { key: `key-${id}`, space: 'device' },
    project: DESIGN,
    ownerId: null,
    createdAt: null,
    activeAt: 0,
    summary: null,
    source: null,
    ...overrides
  }
}

function row(id: string, overrides: Partial<HomeRow<null>> = {}): HomeRow<null> {
  return { ...file(id), archived: false, ...overrides }
}

function entry(key: string, space: string, overrides: Partial<FileEntry> = {}): FileEntry {
  return {
    key,
    space,
    stage: null,
    archived: null,
    previewHash: null,
    moves: [],
    movedTo: null,
    ...overrides
  }
}

function snapshot(entries: FileEntry[], spaces: string[] = ['device']): WorkSnapshot {
  return {
    spaces: new Map(
      spaces.map((id): [string, Space] => [
        id,
        { id, kind: 'device', serverId: null, projectId: null, key: 'TMD' }
      ])
    ),
    files: new Map(entries.map((item) => [item.key, item])),
    tasks: new Map()
  }
}

describe('mergeHomeFiles', () => {
  test('keeps one file per work key, under its first source, with the latest activity', () => {
    const merged = mergeHomeFiles([
      file('a', { activeAt: 10 }),
      file('b', { ref: null }),
      file('a2', { ref: { key: 'key-a', space: 'device' }, activeAt: 30 }),
      file('c', { ref: null })
    ])
    expect(merged.map((item) => item.id)).toEqual(['a', 'b', 'c'])
    expect(merged[0]?.activeAt).toBe(30)
  })
})

describe('joinWork and writable', () => {
  test('reads the archive mark from the store, open by default, and no stage a file once had', () => {
    const store = snapshot([
      entry('key-a', 'device', {
        stage: { id: 'in-review', by: 'me', at: 1 },
        archived: { by: 'me', at: 2 }
      })
    ])
    const [a, b] = joinWork([file('a'), file('b')], store)
    expect(a?.archived).toBe(true)
    expect(a && 'stage' in a).toBe(false)
    expect(b?.archived).toBe(false)
  })

  test('writes where the store holds the file', () => {
    const store = snapshot([entry('key-a', 'project-1')], ['device', 'project-1'])
    const [a] = joinWork([file('a')], store)
    expect(a?.ref).toEqual({ key: 'key-a', space: 'project-1' })
  })

  test('is writable only with a ref in a space the store holds', () => {
    const store = snapshot([])
    expect(writable({ ref: { key: 'k', space: 'device' } }, store)).toBe(true)
    expect(writable({ ref: { key: 'k', space: 'project-9' } }, store)).toBe(false)
    expect(writable({ ref: null }, store)).toBe(false)
  })

  test('is not writable in a space the person only views', () => {
    const store: WorkSnapshot = {
      ...snapshot([]),
      spaces: new Map([
        [
          'project-1',
          {
            id: 'project-1',
            kind: 'project',
            serverId: 's',
            projectId: 'p',
            key: 'TMD',
            role: 'viewer'
          }
        ]
      ])
    }
    expect(writable({ ref: { key: 'k', space: 'project-1' } }, store)).toBe(false)
  })
})

describe('the list', () => {
  const rows = [
    row('Logo', { project: SITE, activeAt: 3, createdAt: 1, ownerId: 'u1' }),
    row('Cards', { activeAt: 1, createdAt: 5, ownerId: 'u2' }),
    row('Archive me', { activeAt: 2, archived: true })
  ]

  test('hides archived files unless asked, and filters by owner, project and query', () => {
    const start = startingFilter()
    expect(filterRows(rows, start, 'en').map((item) => item.id)).toEqual(['Logo', 'Cards'])
    expect(
      filterRows(rows, { ...start, archived: 'archived' }, 'en').map((item) => item.id)
    ).toEqual(['Archive me'])
    expect(filterRows(rows, { ...start, archived: 'all' }, 'en')).toHaveLength(3)
    expect(filterRows(rows, { ...start, owners: ['u2'] }, 'en').map((item) => item.id)).toEqual([
      'Cards'
    ])
    expect(
      filterRows(rows, { ...start, projects: [SITE.id] }, 'en').map((item) => item.id)
    ).toEqual(['Logo'])
    expect(filterRows(rows, { ...start, query: 'SITE' }, 'en').map((item) => item.id)).toEqual([
      'Logo'
    ])
  })

  test('sorts by last active, newest, name and project', () => {
    const ids = (sort: Parameters<typeof sortRows>[1]) =>
      sortRows(rows, sort, 'en').map((item) => item.id)
    expect(ids('lastActive')).toEqual(['Logo', 'Archive me', 'Cards'])
    expect(ids('created')).toEqual(['Cards', 'Archive me', 'Logo'])
    expect(ids('name')).toEqual(['Archive me', 'Cards', 'Logo'])
    expect(ids('project')[2]).toBe('Logo')
  })

  test('knows a filter it started with from one that was changed', () => {
    const start = startingFilter(['drafts'])
    expect(filterUntouched({ ...start }, start)).toBe(true)
    expect(filterUntouched({ ...start, query: 'x' }, start)).toBe(false)
    expect(filterUntouched({ ...start, projects: [] }, start)).toBe(false)
  })

  test('toggles an id in and out', () => {
    expect(toggled(['a'], 'b')).toEqual(['a', 'b'])
    expect(toggled(['a', 'b'], 'a')).toEqual(['b'])
  })

  test('lists each project once, in the order of the files', () => {
    expect(projectsOf(rows)).toEqual([SITE, DESIGN])
  })

  test('moves focus with the arrows, Home and End, within the rows', () => {
    expect(rowFocusTarget('ArrowDown', 0, 3)).toBe(1)
    expect(rowFocusTarget('ArrowDown', 2, 3)).toBe(2)
    expect(rowFocusTarget('ArrowUp', 0, 3)).toBe(0)
    expect(rowFocusTarget('Home', 2, 3)).toBe(0)
    expect(rowFocusTarget('End', 0, 3)).toBe(2)
    expect(rowFocusTarget('a', 0, 3)).toBeNull()
    expect(rowFocusTarget('ArrowDown', -1, 3)).toBeNull()
  })

  test('gives a teammate the same ground every time, within the palette', () => {
    const color = memberColor('user-42')
    expect(memberColor('user-42')).toBe(color)
    expect(color).toBeGreaterThanOrEqual(1)
    expect(color).toBeLessThanOrEqual(MEMBER_COLORS)
  })
})

describe('the Board', () => {
  test('shows every project when the picked one has gone', () => {
    expect(boardProject([DESIGN], DESIGN.id)).toBe(DESIGN.id)
    expect(boardProject([DESIGN], SITE.id)).toBe(ALL_PROJECTS)
    expect(boardProject([DESIGN], null)).toBe(ALL_PROJECTS)
  })

  test('steps a stage along the columns, and not past either end', () => {
    expect(stageStep('backlog', 1)).toBe('in-progress')
    expect(stageStep('in-progress', -1)).toBe('backlog')
    expect(stageStep('backlog', -1)).toBeUndefined()
    expect(stageStep('canceled', 1)).toBeUndefined()
  })
})

describe('ageLabel', () => {
  const now = Date.UTC(2026, 11, 3, 12)
  const options = { justNow: 'now' }

  test('says now, then the age in its largest unit, in a row and on a card', () => {
    expect(ageLabel(now - 1000, now, 'en', options)).toBe('now')
    expect(ageLabel(now - 9 * 60_000, now, 'en', options)).toBe('9m')
    expect(ageLabel(now - 3 * 3_600_000, now, 'en', options)).toBe('3h')
    expect(ageLabel(now - 9 * 60_000, now, 'en', { ...options, prose: true })).toBe('9m ago')
  })

  test('names the day past a month, with the year once it is another', () => {
    expect(ageLabel(Date.UTC(2026, 9, 1, 12), now, 'en', options)).toBe('Oct 1')
    expect(ageLabel(Date.UTC(2025, 9, 1, 12), now, 'en', options)).toBe('Oct 1, 2025')
  })

  test('is empty for an unknown time', () => {
    expect(ageLabel(0, now, 'en', options)).toBe('')
  })
})
