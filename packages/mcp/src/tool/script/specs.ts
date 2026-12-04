/**
 * Forevector: the script layer tools. A script layer is a frame whose children a Design JSX
 * script builds, keeping the script and the values it reads (`params`) on the frame, so it can
 * be run again with new values. Agents read a script, write one (making a frame a script layer)
 * and run it again; each run happens in the app's sandbox, with no network, as one undo step.
 * Nothing here reaches Node: the server sends each call to the app (`./call`), which answers in
 * `src/app/forevector/script/agents.ts`.
 */
import * as v from 'valibot'

import type { ToolDescriptor } from '#mcp/tool/metadata'

/** The longest script a frame keeps (`SCRIPT_SOURCE_MAX` in the app). */
export const SCRIPT_SOURCE_MAX = 256_000
/** The most values one script reads (`SCRIPT_PARAMS_MAX` in the app). */
export const SCRIPT_PARAMS_MAX = 32

export const GET_SCRIPT_DESCRIPTION =
  "Read a script layer: a frame whose children a Design JSX script builds. With node_id, returns that frame's source, its params (the values the script reads as `params.name`), who ran it last and when, and its children's ids. Without node_id, lists the page's script layers with their params."

export const SET_SCRIPT_DESCRIPTION =
  "Write a frame's Design JSX script and its params, making the frame a script layer if it is not one, then run it so the script's output replaces the frame's children (run: false only saves). The script reads its values as a frozen `params` object, for example `Array.from({ length: params.count }, ...)`, and runs in a sandbox with no network and a short time limit. params replaces all saved values when given."

export const RUN_SCRIPT_DESCRIPTION =
  "Run a script layer again, rebuilding the frame's children from its saved script. params given are merged over the saved ones and kept, so a person's Run again gives the same result."

const nodeIdSchema = v.pipe(v.string(), v.minLength(1), v.description('The script layer frame id'))

const paramsInputSchema = v.pipe(
  v.record(
    v.pipe(v.string(), v.regex(/^[A-Za-z_$][\w$]{0,63}$/)),
    v.union([v.string(), v.number(), v.boolean()])
  ),
  v.maxEntries(SCRIPT_PARAMS_MAX),
  v.description(
    `Values the script reads as params.name: text, numbers or true/false, up to ${SCRIPT_PARAMS_MAX}`
  )
)

export const SCRIPT_TOOLS = [
  {
    name: 'get_script',
    description: GET_SCRIPT_DESCRIPTION,
    effect: 'read',
    input: v.strictObject({ node_id: v.optional(nodeIdSchema) })
  },
  {
    name: 'set_script',
    description: SET_SCRIPT_DESCRIPTION,
    effect: 'write',
    input: v.strictObject({
      node_id: nodeIdSchema,
      source: v.optional(
        v.pipe(
          v.string(),
          v.minLength(1),
          v.maxLength(SCRIPT_SOURCE_MAX),
          v.description(
            'Design JSX: one JSX expression, or statements that end with return and the JSX'
          )
        )
      ),
      params: v.optional(paramsInputSchema),
      run: v.optional(
        v.pipe(v.boolean(), v.description('Run it now (default true); false only saves'))
      )
    })
  },
  {
    name: 'run_script',
    description: RUN_SCRIPT_DESCRIPTION,
    effect: 'write',
    input: v.strictObject({ node_id: nodeIdSchema, params: v.optional(paramsInputSchema) })
  }
] as const

export type ScriptToolName = (typeof SCRIPT_TOOLS)[number]['name']

/** The script tools' descriptors, beside the app's own document tools. */
export function scriptToolDescriptors(): ToolDescriptor[] {
  return SCRIPT_TOOLS.map((tool) => ({
    name: tool.name,
    description: tool.description,
    effect: tool.effect,
    availability: 'default',
    capabilities: [tool.effect === 'write' ? 'document:write' : 'document:read'],
    enabled: true
  }))
}
