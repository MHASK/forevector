import { describe, expect, test } from 'bun:test'

import { laysOutLines } from '#dom-css/runtime/white-space'
import { Window } from 'happy-dom'

/** Forevector: blank rows at the top of a `pre` are lines, so its text starts where it is drawn. */
describe('text nodes that lay out lines', () => {
  const window = new Window()
  const { document } = window
  const style = (element: Parameters<typeof window.getComputedStyle>[0]) =>
    window.getComputedStyle(element)

  function textIn(css: string, data: string) {
    const element = document.createElement('div')
    element.setAttribute('style', css)
    const text = document.createTextNode(data)
    element.appendChild(text)
    document.body.appendChild(element)
    return text
  }

  test('white space a pre keeps is a line', () => {
    expect(laysOutLines(textIn('white-space: pre', '   \n   \n'), style)).toBe(true)
    expect(laysOutLines(textIn('white-space: pre-wrap', '   '), style)).toBe(true)
    expect(laysOutLines(textIn('white-space: break-spaces', ' '), style)).toBe(true)
  })

  test('collapsed white space is not', () => {
    expect(laysOutLines(textIn('', '  \n  '), style)).toBe(false)
    expect(laysOutLines(textIn('white-space: nowrap', '   '), style)).toBe(false)
  })

  test('pre-line keeps only its line breaks', () => {
    expect(laysOutLines(textIn('white-space: pre-line', '   '), style)).toBe(false)
    expect(laysOutLines(textIn('white-space: pre-line', ' \n '), style)).toBe(true)
  })

  test('text with letters always is', () => {
    expect(laysOutLines(textIn('', ' a '), style)).toBe(true)
  })
})
