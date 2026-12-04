/**
 * Forevector: the design memory's tools. A file keeps the team's durable guidance: frames pinned
 * as its look, written rules, and rules agents suggested, which only a person accepts. Agents read
 * it before designing and may suggest a rule; they never write one. Nothing here reaches Node, as
 * the app reads the list in the browser; the server sends both to the app (`./call`), which
 * answers in `src/app/forevector/memory/agents.ts`, and the app's own agent has the same
 * `suggest_design_rule` (a test in the app keeps the two equal).
 */
import * as v from 'valibot'

import type { ToolDescriptor } from '#mcp/tool/metadata'

/** The longest rule or reason a file keeps (`MEMORY_TEXT_MAX` in the app). */
export const MEMORY_RULE_MAX = 500

export const GET_DESIGN_MEMORY_DESCRIPTION =
  "A document's design memory, which every agent follows: the rules the team wrote (each with who added it and when), the frames pinned as style references (node ids, names, sizes, notes), and suggestions waiting for a person. Call it before designing in a document. include_images attaches a PNG of each reference."

export const SUGGEST_DESIGN_RULE_DESCRIPTION =
  "Suggest a lasting design rule for a document's memory, such as 'Buttons are 32px tall' or 'Never use pure black'. A person accepts or dismisses it; it is not a rule until then. Suggest only what a person's correction or a review stated, one short rule per call."

export const MEMORY_TOOLS = [
  {
    name: 'get_design_memory',
    description: GET_DESIGN_MEMORY_DESCRIPTION,
    effect: 'read',
    input: v.strictObject({
      include_images: v.optional(
        v.pipe(
          v.boolean(),
          v.description('Attach a PNG of each pinned reference, its longest side up to 512px')
        )
      )
    })
  },
  {
    name: 'suggest_design_rule',
    description: SUGGEST_DESIGN_RULE_DESCRIPTION,
    effect: 'write',
    input: v.strictObject({
      rule: v.pipe(
        v.string(),
        v.minLength(1),
        v.maxLength(MEMORY_RULE_MAX),
        v.description('The rule, as one short sentence')
      ),
      reason: v.optional(
        v.pipe(
          v.string(),
          v.maxLength(MEMORY_RULE_MAX),
          v.description('What it came from, such as the correction a person made')
        )
      ),
      after_review: v.optional(
        v.pipe(v.boolean(), v.description('True when it comes out of a review of your work'))
      )
    })
  }
] as const

export type MemoryToolName = (typeof MEMORY_TOOLS)[number]['name']

/** The memory tools' descriptors, beside the app's own document tools. */
export function memoryToolDescriptors(): ToolDescriptor[] {
  return MEMORY_TOOLS.map((tool) => ({
    name: tool.name,
    description: tool.description,
    effect: tool.effect,
    availability: 'default',
    capabilities: [tool.effect === 'write' ? 'document:write' : 'document:read'],
    enabled: true
  }))
}
