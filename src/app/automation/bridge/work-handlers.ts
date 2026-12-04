/**
 * Forevector: the `work` command, how MCP clients and the CLI reach Home's work tools
 * (`src/app/forevector/work/tools/catalog.ts`). Its arguments are `{ name, args }` with one of:
 *
 * - `check: true`: what the call would ask the person, `{ approval }` (null when it asks
 *   nothing), without running it. The MCP server asks the person through its consent channel
 *   before it sends the call again (`packages/mcp/src/tool/work/call.ts`).
 * - `approved: true`: run it, the person having allowed a risky step where one was asked.
 * - neither: run it, and refuse a risky step, since nobody was asked.
 *
 * A tool's `{ error }` answers `{ ok: false, error }`, as a failed command does. A file a session
 * opens or creates becomes the document its calls that name none work on, as `open_document` does.
 */
import * as v from 'valibot'

import { readAgentSession } from '@/app/automation/agents'
import { rememberSessionDocument } from '@/app/automation/bridge/target'
import { checkWorkTool, runWorkTool } from '@/app/forevector/work/tools/catalog'
import type { WorkHost } from '@/app/forevector/work/tools/host'
import type { WorkStore } from '@/app/forevector/work/types'
import { useWorkStore } from '@/app/forevector/work/use'

const workCommandSchema = v.object({
  name: v.pipe(v.string(), v.minLength(1)),
  args: v.optional(v.unknown()),
  check: v.optional(v.boolean()),
  approved: v.optional(v.boolean()),
  agent: v.optional(v.unknown())
})

export interface WorkHandlerOptions {
  /** The app's host (`app-host.ts`) unless given, loaded on the first call. */
  host?: WorkHost
  store?: () => WorkStore
}

type WorkResponse = { ok: true; result: unknown } | { ok: false; error: string }

function failed(result: unknown): string | null {
  if (!result || typeof result !== 'object' || !('error' in result)) return null
  const { error } = result
  return typeof error === 'string' && Object.keys(result).length === 1 ? error : null
}

export function createWorkHandler(options: WorkHandlerOptions = {}) {
  const store = options.store ?? useWorkStore
  async function host(): Promise<WorkHost> {
    if (options.host) return options.host
    // Loaded on first use: the app's host opens tabs and starts agent runs.
    const { appWorkHost } = await import('@/app/forevector/work/tools/app-host')
    return appWorkHost
  }

  return async function handleWork(args: unknown): Promise<WorkResponse> {
    const parsed = v.safeParse(workCommandSchema, args)
    if (!parsed.success) {
      return { ok: false, error: `Invalid work command:\n${v.summarize(parsed.issues)}` }
    }
    const { name, args: toolArgs, check, approved, agent } = parsed.output
    // Forevector versions: an MCP session outside the app may claim a task (`claim_task`).
    const session = readAgentSession(agent)
    const caller =
      session?.kind === 'mcp' && session.chat === undefined
        ? { session: session.session, label: session.client ?? 'Agent' }
        : undefined
    const context = { store: store(), host: await host(), ...(caller && { caller }) }
    if (check) {
      const checked = checkWorkTool(name, toolArgs, context)
      return 'error' in checked
        ? { ok: false, error: checked.error }
        : { ok: true, result: { approval: checked.approval } }
    }
    const result = await runWorkTool(name, toolArgs, {
      ...context,
      approve: async () => approved === true
    })
    const error = failed(result)
    if (error !== null) return { ok: false, error }
    const opened = openedDocument(result)
    if (opened && session && session.chat === undefined)
      rememberSessionDocument(session.session, opened)
    return { ok: true, result }
  }
}

/** The document a work tool opened, such as `open_file`'s or `create_file`'s tab, if it did. */
function openedDocument(result: unknown): { documentId: string; documentName: string } | null {
  const parsed = v.safeParse(v.object({ document_id: v.string(), name: v.string() }), result)
  return parsed.success
    ? { documentId: parsed.output.document_id, documentName: parsed.output.name }
    : null
}
