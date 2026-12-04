import { describe, expect, test } from 'bun:test'

import { firstScreen, screenList, statusLetter } from '@/app/forevector/versions/review/screens'

import { changeSet, frame, piece } from './fixtures'

const surface = piece({ id: 'surface', name: 'Color/Surface', kind: 'variable' })

function changes() {
  return changeSet({
    pieces: [surface],
    frames: [
      frame({ id: 'home', name: 'Home', status: 'modified' }),
      frame({ id: 'promo', name: 'Promo', status: 'added', pageId: 'page-2', pageName: 'Ads' }),
      frame({ id: 'old', name: 'Old', status: 'deleted' }),
      frame({ id: 'nudged', name: 'Nudged', nudgeOnly: true }),
      frame({ id: 'list', name: 'List', status: 'affected', causeIds: ['surface'] })
    ]
  })
}

describe('changed screens', () => {
  test('group by page with their letter, nudge-only screens left out', () => {
    const list = screenList(changes())
    expect(list.groups.map((group) => group.pageName)).toEqual(['Page 1', 'Ads'])
    expect(list.groups[0]?.screens.map((row) => [row.name, statusLetter(row.status)])).toEqual([
      ['Home', 'M'],
      ['Old', 'D']
    ])
    expect(list.groups[1]?.screens.map((row) => statusLetter(row.status))).toEqual(['A'])
  })

  test('fold the screens changed only through shared pieces, saying via what', () => {
    const list = screenList(changes())
    expect(list.affected).toHaveLength(1)
    expect(list.affected[0]).toMatchObject({ id: 'list', status: null, via: ['Color/Surface'] })
    expect(list.rows.map((row) => row.id)).toEqual(['home', 'old', 'promo', 'list'])
    expect(firstScreen(list)?.id).toBe('home')
  })
})
