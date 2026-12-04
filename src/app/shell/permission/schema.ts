import * as v from 'valibot'

/**
 * A tool call as an agent asks to run it, in ACP's terms: what it does (`kind`), the title the
 * agent gave it, the files it touches, what the agent said it is for, and its raw input.
 * Forevector: and its id, which the chat's transcript shows the call under.
 */
export const toolCallSchema = v.object({
  toolCallId: v.nullish(v.string()),
  title: v.nullish(v.string()),
  kind: v.nullish(v.string()),
  locations: v.nullish(v.array(v.object({ path: v.string() }))),
  content: v.nullish(v.array(v.unknown())),
  rawInput: v.optional(v.unknown())
})

/**
 * Forevector: an agent working on Home's files and tasks asks before a risky step
 * (`src/app/forevector/work/tools/risk.ts`). The editor words the question (`action`) in the
 * agent's name and lists what the step touches (`detail`); the person allows it or not.
 */
export const workQuestionSchema = v.object({
  id: v.number(),
  kind: v.literal('work'),
  agent: v.string(),
  action: v.string(),
  detail: v.array(v.string())
})

/** One of a tool request's answers, as ACP offers it. */
export const permissionOptionSchema = v.object({
  optionId: v.string(),
  name: v.string(),
  kind: v.string()
})

/**
 * What an agent asks the person, as the desktop app holds it (`desktop/src/host/permission.rs`):
 * to run a tool, with ACP's `toolCall` and its options, to switch to a mode in which it runs
 * tools without asking, or for an OpenPencil tool to read or write a file it named.
 * Forevector: or to take a risky step on Home's files and tasks (`work.ts`). Shared by the
 * permission window and the chat's cards (`src/app/forevector/asks`).
 */
export const permissionQuestionSchema = v.variant('kind', [
  v.object({
    id: v.number(),
    kind: v.literal('tool'),
    agent: v.string(),
    params: v.object({ toolCall: toolCallSchema, options: v.array(permissionOptionSchema) })
  }),
  v.object({ id: v.number(), kind: v.literal('mode'), agent: v.string(), mode: v.string() }),
  v.object({
    id: v.number(),
    kind: v.literal('file'),
    /** The MCP client's own name; empty when it gave none. */
    client: v.string(),
    tool: v.string(),
    write: v.boolean(),
    path: v.string()
  }),
  // Forevector: a step an agent working on Home's files and tasks takes once the person allows it.
  workQuestionSchema
])
