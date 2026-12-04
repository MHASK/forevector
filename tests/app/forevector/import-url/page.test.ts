import { beforeEach, describe, expect, test } from 'bun:test'

import type { DesignResource, DesignResourceFetch } from '@open-pencil/dom-css'

import { fetchPublicPage as fetchPage } from '@/app/forevector/import-url/page'

/** What the page fetch answers, by address, as the desktop host or the browser would. */
const answers = new Map<string, DesignResource>()
const asked: { page: string; url: string }[] = []

const fetchFor =
  (page: string): DesignResourceFetch =>
  async (url) => {
    asked.push({ page, url })
    return answers.get(url) ?? null
  }

const fetchPublicPage = (address: string) => fetchPage(address, { fetchFor })

const html = (url: string, text: string, contentType = 'text/html'): DesignResource => ({
  url,
  bytes: new TextEncoder().encode(text),
  contentType
})

beforeEach(() => {
  answers.clear()
  asked.length = 0
})

describe('an agent’s web page', () => {
  test('is fetched as a page of its own address and read against where it ended', async () => {
    answers.set('https://example.com/', html('https://www.example.com/', '<h1>Hi</h1>'))
    expect(await fetchPublicPage('https://example.com/')).toEqual({
      url: 'https://www.example.com/',
      html: '<h1>Hi</h1>',
      rendered: false
    })
    // The page is its own page, so on the desktop its files are held to public addresses too.
    expect(asked).toEqual([{ page: 'https://example.com/', url: 'https://example.com/' }])
  })

  test('never asks for this computer or its network', async () => {
    for (const address of ['http://localhost:3000/', 'http://192.168.0.2/', 'file:///etc/hosts']) {
      await expect(fetchPublicPage(address)).rejects.toThrow()
    }
    expect(asked).toEqual([])
  })

  test('refuses a redirect into the network, and what is not a page', async () => {
    answers.set('https://a.example/', html('http://10.0.0.1/', '<p>inside</p>'))
    answers.set('https://b.example/logo', html('https://b.example/logo', 'PNG', 'image/png'))
    await expect(fetchPublicPage('https://a.example/')).rejects.toThrow('public web pages')
    await expect(fetchPublicPage('https://b.example/logo')).rejects.toThrow('not a web page')
    await expect(fetchPublicPage('https://gone.example/')).rejects.toThrow('Could not read')
  })
})

/** A desktop renderer that answers as the hidden webview would, by address. */
const rendered = new Map<string, { url: string; html: string }>()
const renders: { url: string; typedLocal: boolean | undefined }[] = []
const renderer = async (
  url: string,
  _viewport: unknown,
  options: { typedLocal?: boolean } = {}
): Promise<{ url: string; html: string }> => {
  renders.push({ url, typedLocal: options.typedLocal })
  const page = rendered.get(url)
  if (!page) throw new Error('Could not open the page')
  return page
}
const WINDOW = { width: 1440, height: 900 }

describe('a page rendered with its scripts', () => {
  beforeEach(() => {
    rendered.clear()
    renders.length = 0
  })

  test('is what its scripts built, read against where it ended', async () => {
    rendered.set('https://app.example/', {
      url: 'https://app.example/home',
      html: '<h1>Built</h1>'
    })
    answers.set('https://app.example/', html('https://app.example/', '<div id="root"></div>'))
    expect(await fetchPage('https://app.example/', { fetchFor, render: WINDOW, renderer })).toEqual(
      { url: 'https://app.example/home', html: '<h1>Built</h1>', rendered: true }
    )
    expect(renders).toEqual([{ url: 'https://app.example/', typedLocal: false }])
    expect(asked).toEqual([])
  })

  test('falls back to the HTML the site sent when it cannot be rendered', async () => {
    answers.set('https://static.example/', html('https://static.example/', '<p>Sent</p>'))
    expect(
      await fetchPage('https://static.example/', { fetchFor, render: WINDOW, renderer })
    ).toEqual({ url: 'https://static.example/', html: '<p>Sent</p>', rendered: false })
  })

  test('is refused when its scripts sent it into the network', async () => {
    rendered.set('https://jump.example/', { url: 'http://192.168.1.1/', html: '<p>router</p>' })
    await expect(
      fetchPage('https://jump.example/', { fetchFor, render: WINDOW, renderer })
    ).rejects.toThrow('public web pages')
  })

  test('reaches this computer only when the person gave the address', async () => {
    rendered.set('http://localhost:5173/', { url: 'http://localhost:5173/', html: '<h1>Dev</h1>' })
    await expect(
      fetchPage('http://localhost:5173/', { fetchFor, render: WINDOW, renderer })
    ).rejects.toThrow()
    expect(renders).toEqual([])
    expect(
      await fetchPage('http://localhost:5173/', { fetchFor, render: WINDOW, renderer, typed: true })
    ).toEqual({ url: 'http://localhost:5173/', html: '<h1>Dev</h1>', rendered: true })
    expect(renders).toEqual([{ url: 'http://localhost:5173/', typedLocal: true }])
    // Never another computer on its network, even when given.
    await expect(
      fetchPage('http://192.168.0.2/', { fetchFor, render: WINDOW, renderer, typed: true })
    ).rejects.toThrow('localhost')
  })
})
