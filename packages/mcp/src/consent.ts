import { createInterface } from 'node:readline'

import * as v from 'valibot'

import { createDeferred } from '@open-pencil/std/async'

/** Whether a tool reads a file or writes one. */
export type PathAccess = 'read' | 'write'

export interface PathConsentRequest {
  /** The tool that names the file. */
  tool: string
  access: PathAccess
  /** The file's canonical path, inside the MCP root. */
  path: string
  /** The MCP client's own name, as it introduced itself, such as `claude-code`. */
  client?: string
}

/**
 * Asks whether a tool may read or write a file a caller named. Resolves once allowed and throws
 * once refused. A server without one lets every path inside its root through.
 */
export type PathConsent = (request: PathConsentRequest) => Promise<void>

/**
 * Asks `consent`, when the server asks at all, before `tool` reads or writes a path, naming the
 * client by the name it introduced itself with.
 */
export function askPath(consent: PathConsent | undefined, client: () => string | undefined) {
  return (tool: string, access: PathAccess) => async (path: string) => {
    await consent?.({ tool, access, path, client: client() })
  }
}

/**
 * The tools whose files the app itself opens or saves, so allowing one also gives the app the
 * file; `EDITOR_FILE_TOOLS` in `desktop/src/host/mcp.rs`. An answer for another tool does not
 * stand in for theirs.
 */
const DOCUMENT_TOOLS = new Set([
  'open_document',
  'save_document',
  'create_document',
  'close_document'
])

const answerSchema = v.pipe(
  v.string(),
  v.parseJson(),
  v.object({ type: v.literal('consent'), id: v.number(), allowed: v.boolean() })
)

/**
 * Forevector: a step of a work tool the person allows first, such as archiving files or handing
 * a task to an agent (`src/app/forevector/work/tools/risk.ts` in the app, which says which).
 */
export interface WorkConsentRequest {
  /** The work tool, such as `archive_files`. */
  tool: string
  /** The kind of step, as the app names it, such as `archive` or `move-project`. */
  risk: string
  /** What the step does, as a sentence a person reads: "Archive files". */
  action: string
  /** What it touches, one line each: file names, a task's title. */
  detail: readonly string[]
  /** The MCP client's own name, as it introduced itself. */
  client?: string
}

/** Asks whether a work tool may take a risky step. Resolves once allowed and throws once refused. */
export type WorkConsent = (request: WorkConsentRequest) => Promise<void>

/** The work consent asked over the same channel as a path consent, by that path consent. */
const workConsents = new WeakMap<PathConsent, WorkConsent>()

/**
 * Forevector: the work consent that goes with `consent`: the one `stdioPathConsent` asks over the
 * same streams. A consent without one, or no consent, lets every work step through, as a server
 * without a path consent lets every path inside its root through.
 */
export function workConsentFor(consent: PathConsent | undefined): WorkConsent | undefined {
  return consent ? workConsents.get(consent) : undefined
}

/** One line of a work question as the desktop app's file question shows it, until it asks its own. */
export function workConsentSummary(request: Pick<WorkConsentRequest, 'action' | 'detail'>): string {
  return request.detail.length > 0
    ? `${request.action}: ${request.detail.join(', ')}`
    : request.action
}

/**
 * Asks the program that started the server, over the server's standard streams: a JSON line
 * `{ type: 'consent', id, tool, access, path, client }` out, and `{ type: 'consent', id, allowed }`
 * back. The desktop app starts the server this way and asks the person in a window of its own,
 * which neither the editor nor an agent can answer. An answer holds for the server's lifetime,
 * so saving the same file again does not ask again.
 *
 * Forevector: a work step asks over the same streams (`workConsentFor`), with the line
 * `{ type: 'consent', id, tool, access: 'write', path, client, kind: 'work', risk, action, detail }`,
 * whose `path` is a one-line summary so a host that reads only file questions still shows what is
 * asked. Each work step asks again: allowing one archive does not allow the next.
 */
export function stdioPathConsent(
  input: NodeJS.ReadableStream,
  output: NodeJS.WritableStream
): PathConsent {
  const waiting = new Map<number, ReturnType<typeof createDeferred<boolean>>>()
  const allowed = new Set<string>()
  let next = 0
  let closed = false
  const closedError = () =>
    new Error("The app that answers file questions closed the server's standard input.")
  createInterface({ input })
    .on('line', (line) => {
      const answer = v.safeParse(answerSchema, line)
      if (!answer.success) return
      waiting.get(answer.output.id)?.resolve(answer.output.allowed)
      waiting.delete(answer.output.id)
    })
    // No answer can come any more: what waits fails, and so does every later question.
    .on('close', () => {
      closed = true
      for (const question of waiting.values()) question.reject(closedError())
      waiting.clear()
    })

  /** Writes a question and resolves with the answer. */
  async function ask(question: Record<string, unknown>): Promise<boolean> {
    if (closed) throw closedError()
    const id = next++
    const answer = createDeferred<boolean>()
    waiting.set(id, answer)
    output.write(`${JSON.stringify({ type: 'consent', id, ...question })}\n`)
    return answer.promise
  }

  const pathConsent: PathConsent = async (request) => {
    const kind = DOCUMENT_TOOLS.has(request.tool) ? 'document' : 'file'
    const key = `${kind}:${request.access}:${request.path}`
    if (
      allowed.has(key) ||
      (request.access === 'read' && allowed.has(`${kind}:write:${request.path}`))
    ) {
      return
    }
    if (!(await ask({ ...request }))) {
      const verb = request.access === 'read' ? 'read' : 'write'
      throw new Error(`The person did not allow ${request.tool} to ${verb} ${request.path}.`)
    }
    allowed.add(key)
  }

  const workConsent: WorkConsent = async (request) => {
    const answer = await ask({
      tool: request.tool,
      access: 'write',
      path: workConsentSummary(request),
      ...(request.client !== undefined && { client: request.client }),
      kind: 'work',
      risk: request.risk,
      action: request.action,
      detail: request.detail
    })
    if (!answer) {
      throw new Error(
        `The person did not allow ${request.tool}: ${request.action}. Ask them before trying it again.`
      )
    }
  }
  workConsents.set(pathConsent, workConsent)
  return pathConsent
}
