import { describe, expect, test } from 'bun:test'

import * as v from 'valibot'

import { permissionQuestionSchema, workQuestionSchema } from '@/app/shell/permission/schema'

describe('work questions', () => {
  test('reads a question about a work step as the desktop app sends it', () => {
    const shown: v.InferOutput<typeof workQuestionSchema> = {
      id: 4,
      kind: 'work',
      agent: 'codex',
      action: 'Archive files',
      detail: ['Checkout flow', 'Pricing page']
    }
    expect(v.parse(workQuestionSchema, shown)).toEqual(shown)
    expect(v.parse(permissionQuestionSchema, shown)).toEqual(shown)
  })

  test('refuses a question without what the step touches', () => {
    const shown = { id: 4, kind: 'work', agent: 'Design agent', action: 'Archive?' }
    expect(v.safeParse(workQuestionSchema, shown).success).toBe(false)
  })

  test('keeps the id of the tool call a request is about', () => {
    const shown = {
      id: 2,
      kind: 'tool',
      agent: 'Claude Code',
      params: {
        toolCall: { toolCallId: 'toolu_1', title: 'Write a.ts', kind: 'edit' },
        options: [{ optionId: 'allow', name: 'Allow', kind: 'allow_once' }]
      }
    }
    const read = v.parse(permissionQuestionSchema, shown)
    expect(read.kind === 'tool' && read.params.toolCall.toolCallId).toBe('toolu_1')
  })
})
