/**
 * Forevector: the design memory as the app's own agent has it. Its instructions carry the memory
 * on every message (`designMemoryPrompt`), so it has no tool to read it; it suggests rules with the
 * same `suggest_design_rule` outside agents call over MCP, with the same description and input
 * (`packages/mcp/src/tool/memory/specs.ts`, kept equal by a test).
 */
import { valibotSchema } from '@ai-sdk/valibot'
import { tool, type ToolSet } from 'ai'
import * as v from 'valibot'

import type { EditorStore } from '@/app/editor/active-store'

import { APP_AGENT_NAME, suggestionAnswer } from './agents'
import { suggestRule } from './document'
import { MEMORY_TEXT_MAX } from './schema'

export const SUGGEST_DESIGN_RULE = 'suggest_design_rule'

export const SUGGEST_DESIGN_RULE_DESCRIPTION =
  "Suggest a lasting design rule for a document's memory, such as 'Buttons are 32px tall' or 'Never use pure black'. A person accepts or dismisses it; it is not a rule until then. Suggest only what a person's correction or a review stated, one short rule per call."

const suggestInputSchema = v.strictObject({
  rule: v.pipe(
    v.string(),
    v.minLength(1),
    v.maxLength(MEMORY_TEXT_MAX),
    v.description('The rule, as one short sentence')
  ),
  reason: v.optional(
    v.pipe(
      v.string(),
      v.maxLength(MEMORY_TEXT_MAX),
      v.description('What it came from, such as the correction a person made')
    )
  ),
  after_review: v.optional(
    v.pipe(v.boolean(), v.description('True when it comes out of a review of your work'))
  )
})

/** The memory tools the app's own agent gets beside the design tools, on `store`'s document. */
export function designMemoryAITools(store: EditorStore): ToolSet {
  return {
    [SUGGEST_DESIGN_RULE]: tool({
      description: SUGGEST_DESIGN_RULE_DESCRIPTION,
      inputSchema: valibotSchema(suggestInputSchema),
      execute: ({ rule, reason, after_review: afterReview }) =>
        Promise.resolve(
          suggestionAnswer(
            suggestRule(store, {
              text: rule,
              reason,
              source: afterReview ? 'review' : 'agent',
              by: { name: APP_AGENT_NAME, kind: 'agent' }
            })
          )
        )
    })
  }
}
