import { describe, expect, test } from 'bun:test'

import { codeBoards } from '@/app/forevector/canvas/brand/mentions'
import { editedFiles, toolCall, transcript } from '@/app/forevector/canvas/brand/transcript'

const LINES = [
  'Looking at the page first.',
  '› Read Home.dc.html',
  '› Grep --color',
  '› Edit Home.dc.html',
  'Tightened the header.',
  '',
  'Spacing now follows the scale.',
  '› Write About.dc.html',
  '› Edit Home.dc.html',
  'Done.'
]

describe('agent transcript', () => {
  test('reads a bridge tool line as the tool and what it worked on', () => {
    expect(toolCall('› Edit Home.dc.html')).toEqual({ tool: 'Edit', target: 'Home.dc.html' })
    expect(toolCall('› TodoWrite')).toEqual({ tool: 'TodoWrite', target: '' })
    expect(toolCall('Edit Home.dc.html')).toBeNull()
    expect(toolCall('› ')).toBeNull()
  })

  test('folds runs of tool calls into steps named by what they did, between the text', () => {
    const blocks = transcript(LINES)
    expect(blocks.map((block) => block.kind)).toEqual(['text', 'steps', 'text', 'steps', 'text'])
    expect(blocks[1]).toEqual({
      kind: 'steps',
      label: 'Reading, Searching, Editing',
      calls: [
        { verb: 'Reading', target: 'Home.dc.html' },
        { verb: 'Searching', target: '--color' },
        { verb: 'Editing', target: 'Home.dc.html' }
      ]
    })
    expect(blocks[2]).toEqual({
      kind: 'text',
      text: 'Tightened the header.\n\nSpacing now follows the scale.'
    })
  })

  test('names a tool it does not know by its own name, and drops blank lines before text', () => {
    expect(transcript(['', '› Paint hero.png'])).toEqual([
      { kind: 'steps', label: 'Paint', calls: [{ verb: 'Paint', target: 'hero.png' }] }
    ])
  })

  test('lists the files a run changed once each, in the order it first changed them', () => {
    expect(editedFiles(LINES)).toEqual(['Home.dc.html', 'About.dc.html'])
  })
})

describe('artboard mentions', () => {
  const isBoard = (name: string) => name === 'Home.dc.html'

  test('makes a bare artboard file inline code, leaving code, other files and text alone', () => {
    expect(codeBoards('Edited Home.dc.html and Other.dc.html.', isBoard)).toBe(
      'Edited `Home.dc.html` and Other.dc.html.'
    )
    expect(codeBoards('See `Home.dc.html`.', isBoard)).toBe('See `Home.dc.html`.')
  })
})
