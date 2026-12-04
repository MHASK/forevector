import { describe, expect, test } from 'bun:test'

import { commentLineBreaksPlugin } from '@/app/comments/format'
import { mentionPlugin } from '@/app/comments/mentions/plugin'
import { createMarkdownParser } from '@/app/shell/markdown/config'

/** A comment as the message renders it: the tree Comark hands the renderer. */
async function rendered(text: string) {
  const parse = await createMarkdownParser(false, undefined, [
    mentionPlugin(),
    commentLineBreaksPlugin()
  ])
  return (await parse(text, { streaming: false })).nodes
}

describe('line breaks in comments', () => {
  test('a Shift+Enter line break shows as a line break', async () => {
    expect(await rendered('Spacing feels tight here\naround the header block.')).toEqual([
      ['p', {}, 'Spacing feels tight here', ['br', {}], 'around the header block.']
    ])
  })

  test('formatting, links and lists stay as they were', async () => {
    expect(
      await rendered('Make **this**\n*bigger*, see [docs](https://x.dev)\n\n- one\n- two')
    ).toEqual([
      [
        'p',
        {},
        'Make ',
        ['strong', {}, 'this'],
        ['br', {}],
        ['em', {}, 'bigger'],
        ', see ',
        ['a', { href: 'https://x.dev' }, 'docs']
      ],
      ['ul', {}, ['li', {}, 'one'], ['li', {}, 'two']]
    ])
  })

  test('blank lines still part paragraphs, and code keeps its own lines', async () => {
    expect(await rendered('one\n\ntwo')).toEqual([
      ['p', {}, 'one'],
      ['p', {}, 'two']
    ])
    const code = await rendered('```\na\nb\n```')
    expect(JSON.stringify(code)).not.toContain('"br"')
  })
})
