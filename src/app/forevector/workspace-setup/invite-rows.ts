import { computed, shallowRef, type Ref } from 'vue'

import { CloudAPIError } from '@open-pencil/cloud/client'

import { teamClient } from '@/app/cloud/teams/client'

import {
  checkInviteRows,
  emailsIn,
  pasteIntoRows,
  rowsToSend,
  startingInviteRows,
  type InviteProblem,
  type InviteRow
} from './invites'

function inviteProblemOf(error: unknown): InviteProblem {
  if (!(error instanceof CloudAPIError)) return 'unavailable'
  if (error.code === 'already_member') return 'already-member'
  if (error.code === 'rate_limited' || error.status === 429) return 'rate-limited'
  if (error.status === 400 || error.status === 422) return 'invalid'
  return 'unavailable'
}

/**
 * Forevector: the invite step's rows: an email and a role each, a pasted list spread over them,
 * and sending, which invites each typed address to the workspace and keeps its link to pass on in
 * case the email doesn't arrive. A row the server refuses says why; the others still go.
 */
export function useInviteRows(options: {
  serverId: string
  workspaceId: Readonly<Ref<string | null>>
  ownEmail: () => string | null
  busy: Ref<boolean>
}) {
  const rows = shallowRef<InviteRow[]>(startingInviteRows())

  function setRow(index: number, change: Partial<InviteRow>): void {
    rows.value = rows.value.map((row, at) =>
      at === index ? { ...row, ...change, problem: null } : row
    )
  }

  /** Puts a pasted list in the rows; false for one address, which the field takes as typed. */
  function paste(index: number, text: string): boolean {
    if (emailsIn(text).length < 2) return false
    rows.value = pasteIntoRows(rows.value, index, text)
    return true
  }

  function addRow(): void {
    rows.value = [...rows.value, ...startingInviteRows().slice(0, 1)]
  }

  function removeRow(index: number): void {
    rows.value = rows.value.filter((_, at) => at !== index)
    if (rows.value.length === 0) addRow()
  }

  /** Whether a typed row waits to be sent; then the step's button sends instead of going on. */
  const unsent = computed(() => rows.value.some((row) => !row.sent && row.email.trim()))

  function update(key: number, change: Partial<InviteRow>): void {
    rows.value = rows.value.map((row) => (row.key === key ? { ...row, ...change } : row))
  }

  async function send(): Promise<void> {
    const workspace = options.workspaceId.value
    const client = teamClient(options.serverId)
    if (!workspace || options.busy.value) return
    const checked = checkInviteRows(rows.value, options.ownEmail())
    rows.value = checked
    if (checked.some((row) => row.problem)) return
    options.busy.value = true
    try {
      for (const row of rowsToSend(checked)) {
        try {
          if (!client) throw new Error('The server is out of reach')
          const created = await client.inviteToWorkspace(workspace, {
            email: row.email,
            role: row.role
          })
          update(row.key, { sent: true, link: created.acceptanceURL })
        } catch (error) {
          update(row.key, { problem: inviteProblemOf(error) })
        }
      }
      // The same address typed twice went once; its other rows go with it.
      const sentTo = new Set(rows.value.filter((row) => row.sent).map((row) => row.email))
      rows.value = rows.value.filter(
        (row) => row.sent || !sentTo.has(row.email.trim().toLowerCase())
      )
    } finally {
      options.busy.value = false
    }
  }

  return { rows, unsent, setRow, paste, addRow, removeRow, send }
}
