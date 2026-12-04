import { describe, expect, test } from 'bun:test'

import { Window } from 'happy-dom'

import { asDouble } from '@open-pencil/test-support/doubles'

import { pseudoContent } from '../src/capture/pseudo'

const window = new Window()
const element = asDouble<Element>(window.document.createElement('span'))
element.setAttribute('data-count', '3')

describe('pseudoContent', () => {
  test('reads quoted text, its escapes, and attr()', () => {
    expect(pseudoContent('"→ "', element, 'https://a.example/').text).toBe('→ ')
    expect(pseudoContent('"\\2192  next"', element, 'https://a.example/').text).toBe('→ next')
    expect(pseudoContent('"(" attr(data-count) ")"', element, 'https://a.example/').text).toBe(
      '(3)'
    )
  })

  test('shows a picture for url(), at its full address', () => {
    expect(pseudoContent('url("icons/star.svg")', element, 'https://a.example/x/')).toEqual({
      text: '',
      image: 'https://a.example/x/icons/star.svg'
    })
    expect(pseudoContent('url(javascript:alert(1))', element, 'https://a.example/').image).toBe(
      undefined
    )
  })

  test('leaves out counters it cannot number', () => {
    expect(pseudoContent('counter(item) ". "', element, 'https://a.example/').text).toBe('. ')
  })
})
