import { compact, uniq } from 'es-toolkit'

import type { WorkspaceRole } from '@open-pencil/cloud/contract'

/**
 * Forevector: the people a new workspace invites, one email per row. A list pasted into a row,
 * as copied from a mail client or a spreadsheet, becomes a row for each address in it.
 */

/** The role an invitation starts with: people invited to a team's workspace edit in it. */
export const DEFAULT_INVITE_ROLE: WorkspaceRole = 'editor'

/** As many rows as the step starts with, so the first few people need no "Add another". */
export const INVITE_ROWS_AT_START = 3

/** Why an invitation was not sent, as the step words it beside its row. */
export type InviteProblem = 'invalid' | 'self' | 'already-member' | 'rate-limited' | 'unavailable'

export interface InviteRow {
  key: number
  email: string
  role: WorkspaceRole
  /** Sent to the server, which mails it; the row then keeps still. */
  sent: boolean
  /** The invitation's link, to pass on when its email doesn't arrive. */
  link: string | null
  problem: InviteProblem | null
}

const EMAIL = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/

/** Whether `text` is one email address, the server's check aside. */
export function isEmailAddress(text: string): boolean {
  return EMAIL.test(text.trim())
}

/**
 * The addresses in pasted text, lowercase and each once, in the order they came: separated by
 * commas, semicolons, spaces, or lines, with or without names (`Grace <grace@acme.com>`).
 */
export function emailsIn(text: string): string[] {
  const found = text.match(/[^\s@<>(),;:"']+@[^\s@<>(),;:"']+\.[^\s@<>(),;:"']+/g) ?? []
  return uniq(found.map((email) => email.toLowerCase()))
}

let nextKey = 0

export function inviteRow(email = '', role: WorkspaceRole = DEFAULT_INVITE_ROLE): InviteRow {
  return { key: nextKey++, email, role, sent: false, link: null, problem: null }
}

export function startingInviteRows(): InviteRow[] {
  return Array.from({ length: INVITE_ROWS_AT_START }, () => inviteRow())
}

/**
 * Puts pasted text in the row at `index`: a single address, or none, is typed as it is; a list
 * fills that row and the empty ones after it, then adds rows for the rest. Addresses already
 * listed are left out.
 */
export function pasteIntoRows(
  rows: readonly InviteRow[],
  index: number,
  text: string
): InviteRow[] {
  const emails = emailsIn(text)
  if (emails.length < 2) return [...rows]
  const listed = new Set(compact(rows.map((row) => row.email.trim().toLowerCase())))
  const fresh = emails.filter((email) => !listed.has(email))
  const role = rows.at(index)?.role ?? DEFAULT_INVITE_ROLE
  const next = [...rows]
  let at = index
  for (const email of fresh) {
    while (at < next.length && (next[at].sent || next[at].email.trim())) at++
    if (at < next.length) next[at] = { ...next[at], email, role, problem: null }
    else next.push(inviteRow(email, role))
    at++
  }
  return next
}

/** The rows still to send, each with the problem that stops it, if any. */
export function checkInviteRows(rows: readonly InviteRow[], ownEmail: string | null): InviteRow[] {
  const own = ownEmail?.trim().toLowerCase() ?? null
  return rows.map((row) => {
    const email = row.email.trim().toLowerCase()
    if (row.sent || !email) return { ...row, problem: null }
    let problem: InviteProblem | null = null
    if (!isEmailAddress(email)) problem = 'invalid'
    else if (email === own) problem = 'self'
    return { ...row, email, problem }
  })
}

/** The rows to send now: typed, not sent yet, without a problem, each address once. */
export function rowsToSend(rows: readonly InviteRow[]): InviteRow[] {
  const seen = new Set<string>()
  return rows.filter((row) => {
    const email = row.email.trim().toLowerCase()
    if (row.sent || !email || row.problem || seen.has(email)) return false
    seen.add(email)
    return true
  })
}
