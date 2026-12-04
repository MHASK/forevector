/**
 * Forevector: Home's work tools as the server runs them. Every call goes to the app as the `work`
 * command (`src/app/automation/bridge/work-handlers.ts`): first to learn whether the step asks the
 * person, then, once allowed, to run it. Their names and inputs are in `./specs`.
 */
import type { ServerContext } from '@modelcontextprotocol/server'
import * as v from 'valibot'

import { workConsentFor, type PathConsent, type WorkConsent } from '#mcp/consent'
import { fail, ok, type MCPResult } from '#mcp/result'
import { sendCommand, type RPCSender } from '#mcp/tool/rpc'
import { WORK_TOOL_SPECS } from '#mcp/tool/work/specs'

/** What the app says a step asks the person, from the `work` command with `check`. */
const checkResultSchema = v.object({
  approval: v.nullable(
    v.object({
      tool: v.string(),
      risk: v.object({ kind: v.string(), count: v.number() }),
      detail: v.array(v.string())
    })
  )
})

/** Each kind of step that asks first, as a sentence a person reads (`risk.ts` in the app). */
const RISK_ACTIONS: Readonly<Record<string, string>> = {
  archive: 'Archive files',
  'move-project': 'Move files to another project',
  'bulk-stage': 'Move files to another stage',
  'assign-people': 'Assign people to a task',
  'start-agent': 'Hand a task to an agent',
  'discard-changes': 'Close a file without saving it',
  'save-to-path': 'Save a file to a new place'
}

export function workRiskAction(kind: string, tool: string): string {
  return RISK_ACTIONS[kind] ?? `Run ${tool}`
}

/** A preview in a tool's answer: an image, with the rest of the answer beside it. */
const previewSchema = v.looseObject({
  base64: v.string(),
  mimeType: v.pipe(v.string(), v.startsWith('image/'))
})

/** A file's preview goes back as an image, with the rest of the answer as text. */
function workResult(name: string, result: unknown): MCPResult {
  const preview = v.safeParse(previewSchema, result)
  if (!preview.success) return ok(result ?? {}, name)
  const { base64, mimeType, ...rest } = preview.output
  const text = ok(rest, name)
  if (text.isError) return text
  return { content: [...text.content, { type: 'image', data: base64, mimeType }] }
}

/**
 * Runs a work tool through the app: asks the app what the step would ask the person, asks them
 * through `consent` when it does, and then has the app run it as allowed. Without a consent every
 * step goes through, as paths do without one.
 */
export async function callWorkTool(
  sendRPC: RPCSender,
  call: {
    name: string
    args: Record<string, unknown>
    /** The session the call comes from, as other tool calls carry it. */
    agent?: unknown
    consent: WorkConsent | undefined
    client: string | undefined
  }
): Promise<MCPResult> {
  const { name, args, consent, client } = call
  const sent = { name, args, ...(call.agent !== undefined && { agent: call.agent }) }
  try {
    const checked = await sendCommand(sendRPC, 'work', { ...sent, check: true })
    const { approval } = v.parse(checkResultSchema, checked.result)
    if (approval && consent) {
      await consent({
        tool: name,
        risk: approval.risk.kind,
        action: workRiskAction(approval.risk.kind, name),
        detail: approval.detail,
        ...(client !== undefined && { client })
      })
    }
    const res = await sendCommand(sendRPC, 'work', { ...sent, approved: true })
    return workResult(name, res.result)
  } catch (e) {
    return fail(e)
  }
}

/** The server a session's tools belong to, for the name its client introduced itself with. */
interface ClientServer {
  getClientVersion(): { name: string } | undefined
}

/**
 * Every work tool as the server registers it, for a session: its name, its input, and a handler
 * that goes to the app as `callWorkTool` sends it, with the session's `agent` stamp, asking the
 * person over `pathConsent`'s channel (`workConsentFor`).
 */
export function workTools(
  sendRPC: RPCSender,
  pathConsent: PathConsent | undefined,
  server: ClientServer,
  agent: (meta: Record<string, unknown> | undefined) => unknown
) {
  const consent = workConsentFor(pathConsent)
  return WORK_TOOL_SPECS.map(
    (spec) =>
      [
        spec.name,
        { inputSchema: spec.input },
        async (args: Record<string, unknown>, context: ServerContext): Promise<MCPResult> =>
          callWorkTool(sendRPC, {
            name: spec.name,
            args,
            agent: agent(context.mcpReq._meta),
            consent,
            client: server.getClientVersion()?.name
          })
      ] as const
  )
}
