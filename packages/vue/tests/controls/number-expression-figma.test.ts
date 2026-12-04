import { describe, expect, test } from 'bun:test'

import { evaluateNumberExpression } from '#vue/controls/number-expression'

function value(expression: string, current = 20): number {
  const result = evaluateNumberExpression(expression, { current })
  if (!result.ok) throw new Error(`Expected expression to succeed: ${result.error}`)
  return result.value
}

describe('maths in number fields, as Figma takes it', () => {
  test('the four operations, brackets, and relative edits', () => {
    expect(value('20*2')).toBe(40)
    expect(value('+10')).toBe(30)
    expect(value('/2')).toBe(10)
    expect(value('*3')).toBe(60)
    expect(value('(10+5)*2')).toBe(30)
    expect(value('100/3*3')).toBe(100)
  })

  test('^ raises to a power, tighter than a sign and from the right', () => {
    expect(value('2^3')).toBe(8)
    expect(value('2^3^2')).toBe(512)
    // A leading sign edits the current value, so the sign goes in brackets here.
    expect(value('(-2^2)')).toBe(-4)
    expect(value('2^-1')).toBe(0.5)
    expect(value('3*2^2')).toBe(12)
    expect(value('(1+1)^4')).toBe(16)
  })

  test('a leading ^ raises the current value', () => {
    expect(value('^2')).toBe(400)
    expect(evaluateNumberExpression('^2', { current: 20 })).toMatchObject({ kind: 'relative' })
  })

  test('a stray ^ is a syntax error', () => {
    for (const expression of ['2^', '2^^3', '^']) {
      expect(evaluateNumberExpression(expression, { current: 20 })).toMatchObject({ ok: false })
    }
  })
})
