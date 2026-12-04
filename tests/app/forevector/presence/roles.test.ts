import { describe, expect, test } from 'bun:test'

import type { PeerRole } from '@open-pencil/collab'

import { canSendChat, showsChatFrom } from '@/app/forevector/presence/chat/roles'

describe('cursor chat and roles', () => {
  test('viewers read chat but do not send it', () => {
    expect(canSendChat('view')).toBe(false)
    expect(showsChatFrom('view')).toBe(false)
  })

  test.each<PeerRole>(['comment', 'edit'])('%s may send chat', (role) => {
    expect(canSendChat(role)).toBe(true)
    expect(showsChatFrom(role)).toBe(true)
  })

  test('a room without passes leaves everyone chatting', () => {
    expect(canSendChat(null)).toBe(true)
    expect(canSendChat(undefined)).toBe(true)
    expect(showsChatFrom(undefined)).toBe(true)
  })
})
