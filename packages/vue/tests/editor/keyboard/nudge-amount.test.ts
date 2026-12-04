import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'

import { Window } from 'happy-dom'
import { effectScope } from 'vue'

import { createEditor, type Editor } from '@open-pencil/core'

import { bindNudgeKeys } from '#vue/editor/keyboard/nudge'

/** The browser globals the nudge keys read, from a happy-dom window, put back after the suite. */
const DOM_GLOBALS = [
  'window',
  'document',
  'KeyboardEvent',
  'Element',
  'HTMLElement',
  'HTMLInputElement',
  'HTMLTextAreaElement',
  'HTMLButtonElement'
] as const
const saved = new Map<string, PropertyDescriptor | undefined>()
let dom: Window

beforeAll(() => {
  dom = new Window()
  for (const name of DOM_GLOBALS) {
    saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name))
    Object.defineProperty(globalThis, name, {
      configurable: true,
      writable: true,
      value: name === 'window' ? dom : Reflect.get(dom, name)
    })
  }
})

afterAll(async () => {
  for (const [name, descriptor] of saved) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor)
    else Reflect.deleteProperty(globalThis, name)
  }
  await dom.happyDOM.close()
})

let editor: Editor
let stop: () => void = () => undefined

afterEach(() => {
  stop()
  editor.dispose()
})

/** A selected rectangle at x 100 with the arrow keys bound. */
function setup() {
  editor = createEditor()
  const rect = editor.graph.createNode('RECTANGLE', editor.state.currentPageId, {
    x: 100,
    y: 100,
    width: 10,
    height: 10
  })
  editor.select([rect.id])
  const scope = effectScope()
  scope.run(() => bindNudgeKeys(editor, undefined))
  stop = () => scope.stop()
  return rect.id
}

function press(code: string, shiftKey = false) {
  window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, shiftKey }))
}

describe('Nudge amount', () => {
  test('1 and 10 with Shift when unset, as in Figma', () => {
    const id = setup()
    press('ArrowRight')
    expect(editor.graph.getNode(id)?.x).toBe(101)
    press('ArrowRight', true)
    expect(editor.graph.getNode(id)?.x).toBe(111)
  })

  test('the amounts from Settings, small alone and big with Shift', () => {
    const id = setup()
    editor.state.nudgePreferences = { small: 0.5, big: 8 }
    press('ArrowLeft')
    expect(editor.graph.getNode(id)?.x).toBe(99.5)
    press('ArrowDown', true)
    expect(editor.graph.getNode(id)?.y).toBe(108)
  })
})
