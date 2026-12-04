import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'

import { readAppURL } from '../src/app-url'
import { editorPage } from '../src/host/page'

const strings = {
  connecting: 'Opening Tomadora…',
  unreachable: 'Tomadora isn’t answering at http://localhost:1440/.',
  setup: 'Set the address of your Tomadora app to open this file.'
}

function policyOf(html: string): string {
  return /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html)?.[1] ?? ''
}

describe('readAppURL', () => {
  test('takes https anywhere and http on this computer only', () => {
    expect(readAppURL('https://tomadora.example/index.html#x')).toEqual({
      ok: true,
      url: 'https://tomadora.example/index.html',
      origin: 'https://tomadora.example'
    })
    expect(readAppURL(' http://localhost:1440 ')).toMatchObject({
      ok: true,
      origin: 'http://localhost:1440'
    })
    for (const local of ['http://127.0.0.1:1440', 'http://[::1]:1440', 'http://app.localhost']) {
      expect(readAppURL(local).ok).toBe(true)
    }
    expect(readAppURL('http://tomadora.example')).toMatchObject({ ok: false, problem: 'insecure' })
  })

  test('refuses what is not an app address', () => {
    expect(readAppURL(undefined)).toMatchObject({ ok: false, problem: 'empty' })
    expect(readAppURL('   ')).toMatchObject({ ok: false, problem: 'empty' })
    for (const bad of [
      'localhost:1440',
      'file:///app',
      // eslint-disable-next-line no-script-url -- Rejection fixture; this URL is never executed.
      'javascript:alert(1)',
      'https://me:pw@a.example'
    ]) {
      expect(readAppURL(bad)).toMatchObject({ ok: false, problem: 'invalid' })
    }
    expect(readAppURL('https://openpencil.dev')).toMatchObject({ ok: false, problem: 'refused' })
    expect(readAppURL('https://app.OpenPencil.dev/x')).toMatchObject({
      ok: false,
      problem: 'refused'
    })
  })
})

describe('editorPage', () => {
  const app = readAppURL('http://localhost:1440/?theme=dark')
  const page = editorPage({
    app,
    scriptURI: 'https://file+.vscode-resource.vscode-cdn.net/ext/dist/webview.js',
    nonce: 'n0nce',
    language: 'de',
    strings
  })

  test('allows its own script, and frames from the app’s origin only', () => {
    expect(policyOf(page)).toBe(
      "default-src 'none'; frame-src http://localhost:1440; script-src 'nonce-n0nce'; style-src 'nonce-n0nce'"
    )
    expect(page).toContain('<script nonce="n0nce" src="https://file+.vscode-resource')
    expect(page).toContain('data-app-url="http://localhost:1440/?theme=dark"')
    expect(page).toContain('<html lang="de">')
    expect(page).not.toContain('<iframe')
  })

  test('escapes what it writes', () => {
    const tricky = editorPage({
      app: readAppURL('https://a.example/?q="><script>x</script>'),
      scriptURI: 'x.js',
      nonce: 'n',
      language: 'en"',
      strings: { ...strings, connecting: '<b>hi</b>' }
    })
    expect(tricky).not.toContain('<script>x</script>')
    expect(tricky).not.toContain('<b>hi</b>')
    expect(tricky).toContain('lang="en&quot;"')
  })

  test('runs nothing and frames nothing without an address', () => {
    const setup = editorPage({
      app: readAppURL(''),
      scriptURI: 'x.js',
      nonce: 'n',
      language: 'en',
      strings
    })
    expect(policyOf(setup)).toBe("default-src 'none'; style-src 'nonce-n'")
    expect(setup).not.toContain('<script')
    expect(setup).toContain(strings.setup)
  })
})

describe('translations', () => {
  const root = new URL('..', import.meta.url)
  const read = (path: string) => readFileSync(new URL(path, root), 'utf8')
  const LOCALES = ['ar', 'de', 'es', 'fr', 'it', 'ja', 'pl', 'pt-br', 'ru', 'zh-cn']
  const source = read('src/extension.ts')
  const messages = [...source.matchAll(/l10n\.t\(\s*'([^']+)'/g)].map((match) => match[1])

  test('every message the extension shows is translated, with its placeholders', () => {
    expect(messages.length).toBeGreaterThan(5)
    for (const locale of LOCALES) {
      const bundle: Record<string, string> = JSON.parse(read(`l10n/bundle.l10n.${locale}.json`))
      for (const message of messages) {
        expect(bundle[message], `${locale}: ${message}`).toBeString()
        expect(bundle[message]?.includes('{0}')).toBe(message.includes('{0}'))
      }
    }
  })

  test('every contribution string is translated', () => {
    const manifest = read('package.json')
    const keys = [...manifest.matchAll(/"%([^%]+)%"/g)].map((match) => match[1])
    const english: Record<string, string> = JSON.parse(read('package.nls.json'))
    for (const key of keys) expect(english[key], key).toBeString()
    for (const locale of LOCALES) {
      const strings: Record<string, string> = JSON.parse(read(`package.nls.${locale}.json`))
      expect(Object.keys(strings).sort()).toEqual(Object.keys(english).sort())
    }
  })
})
