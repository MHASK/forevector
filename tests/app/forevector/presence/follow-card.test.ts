import { describe, expect, test } from 'bun:test'

import type { FollowTarget } from '@/app/presence/types'
import { useFollowCard } from '@/components/forevector/presence/follow-card'

function setup() {
  const followed: (FollowTarget | null)[] = []
  const card = useFollowCard<number>((target) => followed.push(target))
  return { card, followed }
}

describe('a face hover card', () => {
  test('following from the card closes it and passes the target on', () => {
    const { card, followed } = setup()
    card.setOpen(7, true)
    expect(card.isOpen(7)).toBe(true)

    card.follow({ kind: 'person', clientId: 7 })
    expect(card.isOpen(7)).toBe(false)
    expect(followed).toEqual([{ kind: 'person', clientId: 7 }])
  })

  test('stopping following from the card closes it too', () => {
    const { card, followed } = setup()
    card.setOpen(7, true)
    card.follow(null)
    expect(card.isOpen(7)).toBe(false)
    expect(followed).toEqual([null])
  })

  test('one card is open at a time, and a late close leaves the next face open', () => {
    const { card } = setup()
    card.setOpen(7, true)
    card.setOpen(8, true)
    expect(card.isOpen(7)).toBe(false)
    expect(card.isOpen(8)).toBe(true)

    card.setOpen(7, false)
    expect(card.isOpen(8)).toBe(true)
    card.setOpen(8, false)
    expect(card.isOpen(8)).toBe(false)
  })
})
