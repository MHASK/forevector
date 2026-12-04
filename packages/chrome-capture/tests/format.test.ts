import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'

import { repoPath } from '@open-pencil/test-support/paths'

import {
  CAPTURE_FORMAT_VERSION,
  CAPTURE_MARKER,
  CAPTURE_META_NAME,
  captureDocument
} from '../src/format'

/** The app's side of the format, which reads what this package writes. */
const APP_READER = repoPath('src/app/forevector/capture/clipboard.ts')

describe('the capture format', () => {
  test('matches what Tomadora reads', () => {
    const reader = readFileSync(APP_READER, 'utf8')
    expect(reader).toContain(`CAPTURE_MARKER = '${CAPTURE_MARKER}'`)
    expect(reader).toContain(`CAPTURE_META_NAME = '${CAPTURE_META_NAME}'`)
    expect(reader).toContain(`CAPTURE_FORMAT_VERSION = ${CAPTURE_FORMAT_VERSION}`)
  })

  test('escapes what it describes', () => {
    const markup = captureDocument({
      meta: {
        v: 1,
        url: 'https://a.example/?q="x"&y=<z>',
        title: '</title><script>x()</script>',
        scope: 'page',
        width: 1280,
        height: 900
      },
      head: '',
      body: '<body></body>'
    })
    expect(markup).not.toContain('<script>')
    expect(markup).toContain('&lt;/title&gt;')
    expect(markup).toContain('href="https://a.example/?q=&quot;x&quot;&amp;y=&lt;z&gt;"')
  })
})
