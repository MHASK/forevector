import { describe, expect, spyOn, test } from 'bun:test'

import { toUint8Array } from 'js-base64'

import { fetchStub } from '@open-pencil/test-support/fetch'

import {
  getBackgroundService,
  validateBackgroundAssetURL
} from '@/app/forevector/images/background/providers'
import {
  BackgroundAuthError,
  BackgroundTimeoutError
} from '@/app/forevector/images/background/types'

/** A 1 × 1 transparent PNG, what a service answers with. */
const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const PNG = toUint8Array(PNG_BASE64)
const SOURCE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])

type Request = { url: string; init?: RequestInit }

function withFetch(answer: (request: Request, index: number) => Response) {
  const requests: Request[] = []
  const spy = spyOn(globalThis, 'fetch').mockImplementation(
    fetchStub(async (input, init) => {
      const request = { url: input instanceof Request ? input.url : input.toString(), init }
      requests.push(request)
      return answer(request, requests.length - 1)
    })
  )
  return { requests, restore: () => spy.mockRestore() }
}

function pngResponse(url?: string): Response {
  const response = new Response(PNG, { headers: { 'content-type': 'image/png' } })
  if (url) Object.defineProperty(response, 'url', { value: url })
  return response
}

describe('Remove background through fal.ai', () => {
  test('sends the image inline and takes the PNG fal answers with inline', async () => {
    const fetches = withFetch(() =>
      Response.json({ image: { url: `data:image/png;base64,${PNG_BASE64}` } })
    )
    try {
      const result = await getBackgroundService('fal').removeBackground(SOURCE, 'test-key')
      expect(result).toEqual(PNG)
      expect(fetches.requests).toHaveLength(1)
      const [request] = fetches.requests
      expect(request.url).toBe('https://fal.run/fal-ai/birefnet')
      expect(new Headers(request.init?.headers).get('authorization')).toBe('Key test-key')
      const body: unknown = JSON.parse(
        typeof request.init?.body === 'string' ? request.init.body : ''
      )
      expect(body).toMatchObject({ output_format: 'png', sync_mode: true })
      expect(String((body as { image_url: unknown }).image_url)).toStartWith(
        'data:image/png;base64,'
      )
    } finally {
      fetches.restore()
    }
  })

  test('downloads a linked result only from fal’s own hosts', async () => {
    const fetches = withFetch((_, index) =>
      index === 0
        ? Response.json({ image: { url: 'https://v3.fal.media/files/result.png' } })
        : pngResponse('https://v3.fal.media/files/result.png')
    )
    try {
      expect(await getBackgroundService('fal').removeBackground(SOURCE, 'test-key')).toEqual(PNG)
      expect(fetches.requests[1].url).toBe('https://v3.fal.media/files/result.png')
      expect(fetches.requests[1].init?.credentials).toBe('omit')
    } finally {
      fetches.restore()
    }
  })

  test('a rejected key says so, apart from other failures', async () => {
    const answers = [
      new Response('{"detail":"bad key"}', { status: 401 }),
      new Response('{"detail":"busy"}', { status: 503 })
    ]
    const fetches = withFetch(() => answers.shift() ?? new Response(null, { status: 500 }))
    const fal = getBackgroundService('fal')
    try {
      await expect(fal.removeBackground(SOURCE, 'bad')).rejects.toBeInstanceOf(BackgroundAuthError)
      await expect(fal.removeBackground(SOURCE, 'key')).rejects.toThrow(
        'fal.ai could not remove the background (503): {"detail":"busy"}'
      )
    } finally {
      fetches.restore()
    }
  })

  test('an answer that is not an image is refused', async () => {
    const fetches = withFetch(() =>
      Response.json({ image: { url: 'data:text/plain;base64,aGVsbG8=' } })
    )
    try {
      await expect(
        getBackgroundService('fal').removeBackground(SOURCE, 'test-key')
      ).rejects.toThrow('fal.ai returned no image')
    } finally {
      fetches.restore()
    }
  })
})

describe('Remove background through Recraft', () => {
  test('uploads the image as a file, asks for PNG, and downloads from Recraft', async () => {
    const fetches = withFetch((_, index) =>
      index === 0
        ? Response.json({ created: 1, credits: 10, image: { url: 'https://img.recraft.ai/r.png' } })
        : pngResponse('https://img.recraft.ai/r.png')
    )
    try {
      expect(await getBackgroundService('recraft').removeBackground(SOURCE, 'test-key')).toEqual(
        PNG
      )
      const [upload, download] = fetches.requests
      expect(upload.url).toBe('https://external.api.recraft.ai/v1/images/removeBackground')
      expect(new Headers(upload.init?.headers).get('authorization')).toBe('Bearer test-key')
      const form = upload.init?.body
      if (!(form instanceof FormData)) throw new Error('Expected a multipart body')
      expect(form.get('image_format')).toBe('png')
      expect(form.get('file')).toBeInstanceOf(Blob)
      expect(download.url).toBe('https://img.recraft.ai/r.png')
    } finally {
      fetches.restore()
    }
  })

  test('a rejected key is reported as one', async () => {
    const fetches = withFetch(() => new Response('{"code":"unauthorized"}', { status: 403 }))
    try {
      await expect(getBackgroundService('recraft').removeBackground(SOURCE, 'bad')).rejects.toThrow(
        'Recraft API key was rejected'
      )
    } finally {
      fetches.restore()
    }
  })

  test('never follows a result to another host, directly or by redirect', async () => {
    const direct = withFetch(() => Response.json({ image: { url: 'https://example.com/r.png' } }))
    try {
      await expect(getBackgroundService('recraft').removeBackground(SOURCE, 'key')).rejects.toThrow(
        'untrusted'
      )
      expect(direct.requests).toHaveLength(1)
    } finally {
      direct.restore()
    }
    const redirected = withFetch((_, index) =>
      index === 0
        ? Response.json({ image: { url: 'https://img.recraft.ai/r.png' } })
        : pngResponse('https://example.com/r.png')
    )
    try {
      await expect(getBackgroundService('recraft').removeBackground(SOURCE, 'key')).rejects.toThrow(
        'untrusted'
      )
    } finally {
      redirected.restore()
    }
  })
})

describe('Remove background requests', () => {
  test('only HTTPS hosts of the service count as its own', () => {
    expect(validateBackgroundAssetURL('fal', 'https://fal.media/a.png').hostname).toBe('fal.media')
    expect(validateBackgroundAssetURL('recraft', 'https://img.recraft.ai/a.png').hostname).toBe(
      'img.recraft.ai'
    )
    expect(() => validateBackgroundAssetURL('fal', 'http://fal.media/a.png')).toThrow('untrusted')
    expect(() => validateBackgroundAssetURL('fal', 'https://img.recraft.ai/a.png')).toThrow(
      'untrusted'
    )
    expect(() => validateBackgroundAssetURL('recraft', 'https://notrecraft.ai/a.png')).toThrow(
      'untrusted'
    )
  })

  test('an image past the size limit is not sent', async () => {
    const fetches = withFetch(() => new Response(null, { status: 500 }))
    try {
      await expect(
        getBackgroundService('fal').removeBackground(new Uint8Array(26 * 1024 * 1024), 'key')
      ).rejects.toThrow('too large')
      expect(fetches.requests).toHaveLength(0)
    } finally {
      fetches.restore()
    }
  })

  test('an answer that stalls after its headers times out instead of waiting forever', async () => {
    const realSetTimeout = globalThis.setTimeout
    // The deadline runs out at once, after the headers have arrived.
    const timerSpy = spyOn(globalThis, 'setTimeout').mockImplementation(((handler: () => void) =>
      realSetTimeout(handler, 0)) as typeof setTimeout)
    const fetches = withFetch(({ init }) => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"image":'))
          init?.signal?.addEventListener('abort', () =>
            controller.error(new DOMException('aborted', 'AbortError'))
          )
        }
      })
      return new Response(body, { headers: { 'content-type': 'application/json' } })
    })
    try {
      await expect(
        getBackgroundService('fal').removeBackground(SOURCE, 'key')
      ).rejects.toBeInstanceOf(BackgroundTimeoutError)
    } finally {
      fetches.restore()
      timerSpy.mockRestore()
    }
  })
})
