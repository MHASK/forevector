import { describe, expect, test } from 'bun:test'

import {
  checkInviteRows,
  emailsIn,
  inviteRow,
  pasteIntoRows,
  rowsToSend,
  startingInviteRows
} from '@/app/forevector/workspace-setup/invites'

describe('emailsIn', () => {
  test('reads a pasted list however it is separated, with or without names', () => {
    expect(
      emailsIn(
        'Grace <grace@acme.com>, someone@gmail.com;\nAda@Acme.com grace@acme.com'
      )
    ).toEqual(['grace@acme.com', 'someone@gmail.com', 'ada@acme.com'])
  })

  test('finds nothing in text without an address', () => {
    expect(emailsIn('hello there')).toEqual([])
  })
})

describe('pasteIntoRows', () => {
  test('starts with three rows inviting as editors', () => {
    const rows = startingInviteRows()
    expect(rows).toHaveLength(3)
    expect(rows.every((row) => row.role === 'editor' && !row.sent && !row.email)).toBe(true)
  })

  test('fills the row pasted into and the empty ones after it, then adds rows', () => {
    const rows = [inviteRow('lee@acme.com'), inviteRow(), inviteRow('kim@acme.com'), inviteRow()]
    const next = pasteIntoRows(rows, 1, 'a@acme.com, b@acme.com, c@acme.com, lee@acme.com')
    expect(next.map((row) => row.email)).toEqual([
      'lee@acme.com',
      'a@acme.com',
      'kim@acme.com',
      'b@acme.com',
      'c@acme.com'
    ])
  })

  test('gives pasted addresses the role of the row they were pasted into', () => {
    const rows = [inviteRow('', 'viewer')]
    const next = pasteIntoRows(rows, 0, 'a@acme.com b@acme.com')
    expect(next.map((row) => row.role)).toEqual(['viewer', 'viewer'])
  })

  test('leaves a single address to the field, which takes it as typed', () => {
    const rows = startingInviteRows()
    expect(pasteIntoRows(rows, 0, 'a@acme.com').map((row) => row.email)).toEqual(['', '', ''])
  })
})

describe('checkInviteRows', () => {
  test('marks what is not an address, and the person’s own', () => {
    const rows = [inviteRow('grace@acme.com'), inviteRow('grace'), inviteRow('ADA@acme.com')]
    expect(checkInviteRows(rows, 'ada@acme.com').map((row) => row.problem)).toEqual([
      null,
      'invalid',
      'self'
    ])
  })

  test('sends each typed address once, leaving empty and sent rows', () => {
    const sent = { ...inviteRow('kim@acme.com'), sent: true }
    const rows = checkInviteRows(
      [inviteRow('a@acme.com'), inviteRow(' A@acme.com '), inviteRow(), sent],
      null
    )
    expect(rowsToSend(rows).map((row) => row.email)).toEqual(['a@acme.com'])
  })
})
