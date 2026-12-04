/**
 * Forevector: the questions the desktop app holds for the person (`desktop/src/host/permission.rs`):
 * an ACP agent's tool call or mode switch, and an outside agent's file or work step through the
 * MCP server. The app tells the editor's window when they change (`permission:asked`); this reads
 * them with `permission_pending`, each with the token that answers it, and answers one with
 * `permission_reply`. The app decides: it takes an answer once, with that question's token, with
 * one of the question's own options, and only while the question waits; it logs every answer.
 */
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import * as v from 'valibot'
import { shallowRef, type Ref } from 'vue'

import type { PermissionQuestion } from '@/app/shell/permission/questions'
import { permissionQuestionSchema } from '@/app/shell/permission/schema'
import { isTauri } from '@/app/tauri/env'

/** What the desktop app tells the editor's window when its questions change. */
const ASKED_EVENT = 'permission:asked'

const answerKeySchema = v.object({ id: v.number(), token: v.string() })

/** A question the desktop app holds, with the token that answers it. */
export interface DesktopAsk {
  readonly question: PermissionQuestion
  readonly token: string
}

/** The questions as `permission_pending` lists them; those the chat cannot show, apart. */
export function readDesktopAsks(listed: unknown): {
  asks: DesktopAsk[]
  unreadable: { id: number; token: string }[]
} {
  const asks: DesktopAsk[] = []
  const unreadable: { id: number; token: string }[] = []
  for (const entry of Array.isArray(listed) ? listed : []) {
    const key = v.safeParse(answerKeySchema, entry)
    if (!key.success) continue
    const question = v.safeParse(permissionQuestionSchema, entry)
    if (question.success) asks.push({ question: question.output, token: key.output.token })
    else unreadable.push(key.output)
  }
  return { asks, unreadable }
}

const asks = shallowRef<readonly DesktopAsk[]>([])

/** The desktop app's questions waiting for the person, oldest first. */
export const desktopAsks: Readonly<Ref<readonly DesktopAsk[]>> = asks

function reply(id: number, token: string, option: string | null): Promise<unknown> {
  return invoke('permission_reply', { id, token, option })
}

/** Reads the questions again, as the app said they changed. */
export async function refreshDesktopAsks(): Promise<void> {
  let listed: unknown
  try {
    listed = await invoke<unknown>('permission_pending')
  } catch (error) {
    // The cards shown stay until the next change.
    console.error('[asks] could not read the agents’ questions', error)
    return
  }
  const read = readDesktopAsks(listed)
  asks.value = read.asks
  // A question the chat cannot show is refused, as the person cannot answer it.
  for (const { id, token } of read.unreadable) {
    reply(id, token, null).catch((error: unknown) =>
      console.error('[asks] could not refuse an unreadable question', error)
    )
  }
}

let listening = false

/** Starts following the desktop app's questions, once; a browser has none. */
export function followDesktopAsks(): void {
  if (listening || !isTauri()) return
  listening = true
  listen(ASKED_EVENT, () => void refreshDesktopAsks()).catch((error: unknown) =>
    console.error('[asks] could not follow the agents’ questions', error)
  )
  // A reloaded page finds the questions its previous page left waiting.
  void refreshDesktopAsks()
}

/**
 * Answers a question with one of its options, or refuses it with none. Its card goes at once;
 * false when the app did not take the answer, as when the question expired meanwhile.
 */
export async function answerDesktopAsk(ask: DesktopAsk, option: string | null): Promise<boolean> {
  asks.value = asks.value.filter((entry) => entry !== ask)
  try {
    await reply(ask.question.id, ask.token, option)
    return true
  } catch (error) {
    console.warn('[asks] the app did not take the answer', error)
    void refreshDesktopAsks()
    return false
  }
}
