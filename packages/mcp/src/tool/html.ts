/**
 * Forevector: `import_html`, how an agent's HTML becomes editable layers, as the blend has it:
 * the app lays the page out as its browser does and adds the layers in one frame; the HTML is not
 * kept. A page can come inline or, inside the MCP root, as a file the server reads, so a long
 * page never passes through the model; or as the address of a public web page, which the app
 * fetches with its stylesheets, pictures and fonts. The app's side is
 * `src/app/forevector/automation/html.ts`.
 */
import type { ServerContext } from '@modelcontextprotocol/server'
import { omit } from 'es-toolkit'
import * as v from 'valibot'

import { isRecord } from '@open-pencil/std/records'

import type { PathAccess } from '#mcp/consent'
import { fail, ok, type MCPResult } from '#mcp/result'
import { readInsideRoot, resolveSafePath } from '#mcp/tool/output'
import {
  automationTargetSchema,
  sendCommand,
  splitAutomationTarget,
  withTarget,
  type RPCSender
} from '#mcp/tool/rpc'

const optionalNumber = (description: string) =>
  v.optional(v.pipe(v.number(), v.description(description)))

const importEntries = {
  html: v.optional(v.pipe(v.string(), v.minLength(1), v.description('The HTML source'))),
  url: v.optional(
    v.pipe(
      v.string(),
      v.minLength(1),
      v.maxLength(2048),
      v.description(
        'Public http or https web page to import instead of html; the app fetches it and the stylesheets, pictures and fonts it links. The desktop app runs its scripts first, so pages built by scripts import as they show. Addresses on this computer or its network are refused.'
      )
    )
  ),
  name: v.optional(v.pipe(v.string(), v.minLength(1), v.description('Name of the frame'))),
  parent_id: v.optional(v.pipe(v.string(), v.description('Parent node ID (default: the page)'))),
  x: optionalNumber('X of the frame'),
  y: optionalNumber('Y of the frame'),
  width: optionalNumber('Width of the window the page is laid out in (default 1440)'),
  height: optionalNumber('Height of the window the page is laid out in (default 900)')
}

const pathEntry = {
  path: v.optional(
    v.pipe(
      v.string(),
      v.minLength(1),
      v.description(
        'HTML file to import instead of html, absolute or relative to the MCP root. Files it links to are not read.'
      )
    )
  )
}

const inlineInputSchema = v.strictObject({ ...importEntries, ...automationTargetSchema })
const fileInputSchema = v.strictObject({
  ...importEntries,
  ...pathEntry,
  ...automationTargetSchema
})

type ImportHTMLArgs = v.InferOutput<typeof fileInputSchema>

/**
 * The page: its HTML inline, or read from the file `path` names inside `root`, asked first; or the
 * address of a web page, which the app fetches.
 */
async function pageSource(
  args: ImportHTMLArgs,
  root: string | null,
  consent: (path: string) => Promise<void>
): Promise<{ html: string } | { url: string }> {
  const given = [args.html, args.path, args.url].filter((value) => value !== undefined)
  if (given.length > 1) throw new Error('Pass one of html, path and url.')
  if (args.url !== undefined) return { url: args.url }
  if (args.html !== undefined) return { html: args.html }
  if (args.path === undefined) throw new Error('Pass html, url, or path to an HTML file.')
  if (!root) throw new Error('This server reads no files; pass the page as html.')
  const { realPath } = await resolveSafePath(args.path, root)
  await consent(realPath)
  return { html: new TextDecoder().decode(await readInsideRoot(realPath, root)) }
}

/**
 * `import_html` as the server registers it: its name, its input (`path` only where the server has
 * a root to read files inside), and a handler that reads the page, then has the app lay it out and
 * add its layers.
 */
export function importHTMLTool(
  sendRPC: RPCSender,
  root: string | null,
  consent: (tool: string, access: PathAccess) => (path: string) => Promise<void>,
  agent: (meta: Record<string, unknown> | undefined) => unknown
) {
  const handler = async (args: ImportHTMLArgs, context: ServerContext): Promise<MCPResult> => {
    try {
      const { target, args: rest } = splitAutomationTarget(args)
      const source = await pageSource(args, root, consent('import_html', 'read'))
      const res = await sendCommand(sendRPC, 'import_html', {
        ...target,
        ...omit(rest, ['path', 'html', 'url']),
        ...source,
        agent: agent(context.mcpReq._meta)
      })
      return ok(withTarget(isRecord(res.result) ? { ...res.result } : {}, res), 'import_html')
    } catch (e) {
      return fail(e)
    }
  }
  return [
    'import_html',
    { inputSchema: root ? fileInputSchema : inlineInputSchema },
    handler
  ] as const
}
