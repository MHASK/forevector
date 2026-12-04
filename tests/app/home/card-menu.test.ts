import { describe, expect, test } from 'bun:test'

import { cardMenuGroups, ownerColor } from '@/components/home/document/card-menu'
import { PEER_COLORS } from '@/constants'

const labels = {
  cardOpen: 'Open',
  cardOpenInNewTab: 'Open in new tab',
  cardCopyLink: 'Copy link',
  cardRename: 'Rename',
  cardDuplicate: 'Duplicate',
  cardMoveTo: 'Move to…',
  cardArchive: 'Archive',
  cardUnarchive: 'Unarchive',
  addToStarred: 'Add to starred',
  removeFromStarred: 'Remove from starred'
}

const shown = (groups: ReturnType<typeof cardMenuGroups>) =>
  groups.map((group) => group.map((item) => `${item.label}${item.disabled ? ' (off)' : ''}`))

describe('a file card menu', () => {
  test("keeps the reference's items, groups and order, greying what a list can't do", () => {
    const groups = cardMenuGroups(
      { actions: 'Actions', delete: 'Remove from recent' },
      undefined,
      labels
    )
    expect(shown(groups)).toEqual([
      ['Open', 'Open in new tab (off)', 'Copy link (off)'],
      ['Rename (off)', 'Duplicate (off)', 'Move to… (off)'],
      ['Archive (off)', 'Remove from recent']
    ])
  })

  test('puts starring in the first group, worded for the star it has', () => {
    const menu = { actions: 'Actions', delete: 'Delete' }
    expect(shown(cardMenuGroups(menu, false, labels))[0]).toContain('Add to starred')
    expect(shown(cardMenuGroups(menu, true, labels))[0]).toContain('Remove from starred')
  })

  test("takes a list's own items into the second group, its move as Move to…", () => {
    const groups = cardMenuGroups(
      {
        actions: 'Actions',
        delete: 'Delete',
        can: ['copy-link'],
        items: [
          { id: 'move', label: 'Move to project' },
          { id: 'library-team', label: 'Share library with team' }
        ]
      },
      undefined,
      labels
    )
    expect(shown(groups)).toEqual([
      ['Open', 'Open in new tab (off)', 'Copy link'],
      ['Rename (off)', 'Duplicate (off)', 'Move to…', 'Share library with team'],
      ['Archive (off)', 'Delete']
    ])
    expect(groups[1]?.[2]?.id).toBe('move')
  })
})

describe('a file card menu, by where it runs and what the file is', () => {
  test('leaves out what cannot be here, reads Unarchive for an archived file', () => {
    const groups = cardMenuGroups(
      {
        actions: 'Actions',
        can: ['copy-link', 'rename', 'duplicate', 'archive'],
        hidden: ['open-in-new-tab'],
        archived: true
      },
      undefined,
      labels
    )
    expect(shown(groups)).toEqual([
      ['Open', 'Copy link'],
      ['Rename', 'Duplicate', 'Move to… (off)'],
      ['Unarchive']
    ])
  })
})

describe("an owner's colour", () => {
  test('stays the same for the same person and comes from the palette', () => {
    expect(ownerColor('user-1')).toEqual(ownerColor('user-1'))
    expect(PEER_COLORS).toContainEqual(ownerColor('someone-else'))
  })
})
