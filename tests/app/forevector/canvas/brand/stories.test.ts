import { describe, expect, test } from 'bun:test'

import { Window } from 'happy-dom'

import { expectDefined } from '@open-pencil/test-support/assert'
import { asDouble } from '@open-pencil/test-support/doubles'

import {
  componentIndex,
  markedElements,
  markupOf,
  storySelector,
  variablesOf
} from '@/app/forevector/canvas/brand/stories'

const BOARD = { x: 0, y: 0, w: 390, h: 800 }

const CHIPS = `<!doctype html><html><body>
  <span class="op" data-fv-component="Answer option">2</span>
  <span class="op bad" data-fv-component="Answer option" data-fv-state="wrong">1</span>
  <span class='op good' data-fv-state='right' data-fv-component='Answer option'>2</span>
  <span class="op" data-fv-component="Answer option" data-fv-state="wrong">3</span>
</body></html>`

describe('component states marked on elements', () => {
  test('reads the component, the state (default when absent) and a selector for each', () => {
    expect(markedElements(CHIPS)).toEqual([
      {
        component: 'Answer option',
        state: 'default',
        selector: '[data-fv-component="Answer option"]:not([data-fv-state])'
      },
      {
        component: 'Answer option',
        state: 'wrong',
        selector: '[data-fv-component="Answer option"][data-fv-state="wrong"]'
      },
      {
        component: 'Answer option',
        state: 'right',
        selector: '[data-fv-component="Answer option"][data-fv-state="right"]'
      },
      {
        component: 'Answer option',
        state: 'wrong',
        selector: '[data-fv-component="Answer option"][data-fv-state="wrong"]'
      }
    ])
  })

  test('quotes names in selectors', () => {
    expect(storySelector('Say "hi"', 'on')).toBe(
      '[data-fv-component="Say \\"hi\\""][data-fv-state="on"]'
    )
  })

  test('indexes marked elements as states, first of each kept, before whole artboards', () => {
    const entries = componentIndex(
      [
        {
          name: 'Answer option',
          description: '',
          states: ['default', 'wrong', 'right', 'disabled'],
          code: '',
          story: ''
        }
      ],
      {
        'a.html': BOARD,
        'b.html': { ...BOARD, component: 'Answer option', state: 'wrong' },
        'c.html': { ...BOARD, component: 'Card', state: 'default' }
      },
      { 'a.html': CHIPS, 'b.html': '<body></body>', 'c.html': '<body></body>' }
    )
    expect(entries.map((entry) => entry.name)).toEqual(['Answer option', 'Card'])
    const [answer, card] = entries
    expect(answer.stories).toEqual([
      {
        state: 'default',
        board: 'a.html',
        selector: '[data-fv-component="Answer option"]:not([data-fv-state])',
        listed: true
      },
      {
        state: 'wrong',
        board: 'a.html',
        selector: '[data-fv-component="Answer option"][data-fv-state="wrong"]',
        listed: true
      },
      {
        state: 'right',
        board: 'a.html',
        selector: '[data-fv-component="Answer option"][data-fv-state="right"]',
        listed: true
      },
      { state: 'disabled', board: null, selector: null, listed: true }
    ])
    expect(card.inKit).toBe(false)
    expect(card.stories).toEqual([
      { state: 'default', board: 'c.html', selector: null, listed: false }
    ])
  })
})

describe('states found only on the canvas', () => {
  test('list the default state first, the rest in the order drawn', () => {
    const [entry] = componentIndex(
      [],
      { 'a.html': BOARD },
      {
        'a.html': `<b data-fv-component="Chip" data-fv-state="on">x</b><b data-fv-component="Chip">y</b>`
      }
    )
    expect(entry.stories.map((story) => story.state)).toEqual(['default', 'on'])
  })
})

describe('reading a story from its element', () => {
  test('finds the variables its own and matching rules read, hover rules included', () => {
    const window = new Window()
    window.document.write(`<html><head><style>
      :root { --brand: #0c8ce9; --ink: #111; --unused: red }
      .chip { color: var(--ink) }
      .chip:hover { background: var(--brand) }
      .other { color: var(--unused) }
    </style></head><body><span class="chip" style="border-color: var(--line)">x</span></body></html>`)
    const element = asDouble<Element>(expectDefined(window.document.querySelector('.chip')))
    expect(variablesOf(element).map((each) => each.name)).toEqual(['--brand', '--ink', '--line'])
    void window.happyDOM.close()
  })

  test('takes the indentation off its markup', () => {
    const window = new Window()
    window.document.write('<body>\n    <div class="a">\n      <b>x</b>\n    </div>\n</body>')
    const element = asDouble<Element>(expectDefined(window.document.querySelector('.a')))
    expect(markupOf(element)).toBe('<div class="a">\n  <b>x</b>\n</div>')
    void window.happyDOM.close()
  })
})
