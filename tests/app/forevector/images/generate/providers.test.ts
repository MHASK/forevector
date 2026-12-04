import { afterEach, describe, expect, spyOn, test } from 'bun:test'

import { fromUint8Array } from 'js-base64'

import { fetchStub } from '@open-pencil/test-support/fetch'

import {
  getImageProvider,
  refusalDetail,
  trustedPictureURL
} from '@/app/forevector/images/generate/providers'
import { ImageGenerationAuthError } from '@/app/forevector/images/generate/types'

/** A placeholder, never a real key. */
const KEY = 'test-key'
const PICTURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])

interface Sent {
  url: string
  init?: RequestInit
}

let restore: (() => void) | null = null

/** Answers each request in turn with the next of `answers`, recording what was sent. */
function serve(...answers: (() => Response)[]): Sent[] {
  const sent: Sent[] = []
  const spy = spyOn(globalThis, 'fetch').mockImplementation(
    fetchStub(async (input, init) => {
      const url = input instanceof Request ? input.url : input.toString()
      sent.push({ url, init })
      const answer = answers.at(sent.length - 1)
      if (!answer) throw new Error(`Unexpected request ${url}`)
      return answer()
    })
  )
  restore = () => spy.mockRestore()
  return sent
}

function bodyOf(sent: Sent | undefined): unknown {
  return JSON.parse(typeof sent?.init?.body === 'string' ? sent.init.body : 'null')
}

function headersOf(sent: Sent | undefined): Headers {
  return new Headers(sent?.init?.headers)
}

/** A download whose final address, after redirects, was `url`. */
function pictureFrom(url: string): Response {
  const response = new Response(PICTURE, { headers: { 'content-type': 'image/png' } })
  Object.defineProperty(response, 'url', { value: url })
  return response
}

afterEach(() => {
  restore?.()
  restore = null
})

describe('OpenAI', () => {
  const openai = getImageProvider('openai')

  test('asks GPT Image for one picture in the nearest size, as Base64', async () => {
    const sent = serve(() => Response.json({ data: [{ b64_json: fromUint8Array(PICTURE) }] }))
    expect(await openai.generate('a red door', '16:9', KEY)).toEqual(PICTURE)
    expect(sent[0]?.url).toBe('https://api.openai.com/v1/images/generations')
    expect(sent[0]?.init?.method).toBe('POST')
    expect(sent[0]?.init?.credentials).toBe('omit')
    expect(headersOf(sent[0]).get('authorization')).toBe(`Bearer ${KEY}`)
    expect(bodyOf(sent[0])).toEqual({
      model: 'gpt-image-1',
      prompt: 'a red door',
      size: '1536x1024',
      n: 1
    })
  })

  test('a refused key is an auth failure, other refusals quote the service', async () => {
    serve(
      () => Response.json({ error: { message: 'Incorrect API key' } }, { status: 401 }),
      () => Response.json({ error: { message: 'Billing hard limit reached' } }, { status: 400 })
    )
    await expect(openai.generate('x', '1:1', KEY)).rejects.toBeInstanceOf(ImageGenerationAuthError)
    await expect(openai.generate('x', '1:1', KEY)).rejects.toThrow(
      'OpenAI refused the request (400): Billing hard limit reached'
    )
  })

  test('an answer that is not the documented JSON brings no picture', async () => {
    serve(
      () => new Response('<html>busy</html>'),
      () => Response.json({ data: [] }),
      () => Response.json({ data: [{ b64_json: '***' }] })
    )
    await expect(openai.generate('x', '1:1', KEY)).rejects.toThrow(
      'OpenAI answered without a picture'
    )
    await expect(openai.generate('x', '1:1', KEY)).rejects.toThrow(
      'OpenAI answered without a picture'
    )
    await expect(openai.generate('x', '1:1', KEY)).rejects.toThrow('could not be read')
  })
})

describe('Google', () => {
  const gemini = getImageProvider('google')
  const imagen = getImageProvider('google', 'imagen-4.0-generate-001')
  const GEMINI_URL =
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent'

  /** Gemini's answer: a candidate whose parts hold some text and then the picture. */
  function geminiPicture(): Response {
    return Response.json({
      candidates: [
        {
          content: {
            parts: [
              { text: 'Here is the picture.' },
              { inlineData: { mimeType: 'image/png', data: fromUint8Array(PICTURE) } }
            ]
          }
        }
      ]
    })
  }

  test('defaults to Gemini 2.5 Flash Image, asked for a picture only in the chosen shape', async () => {
    const sent = serve(geminiPicture)
    expect(await gemini.generate('a red door', '3:2', KEY)).toEqual(PICTURE)
    expect(sent[0]?.url).toBe(GEMINI_URL)
    expect(headersOf(sent[0]).get('x-goog-api-key')).toBe(KEY)
    expect(sent[0]?.url).not.toContain(KEY)
    expect(bodyOf(sent[0])).toEqual({
      contents: [{ parts: [{ text: 'a red door' }] }],
      generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '3:2' } }
    })
    expect(getImageProvider('google', 'gemini-2.5-flash-image')).toBe(gemini)
  })

  test('Gemini: a blocked prompt, a text-only answer, and one that is not JSON bring no picture', async () => {
    serve(
      () => Response.json({ promptFeedback: { blockReason: 'SAFETY' } }),
      () => Response.json({ candidates: [{ content: { parts: [{ text: 'I cannot.' }] } }] }),
      () => Response.json({ candidates: [{ finishReason: 'IMAGE_SAFETY' }] }),
      () => new Response('not json')
    )
    for (let i = 0; i < 3; i++) {
      await expect(gemini.generate('x', '1:1', KEY)).rejects.toThrow(
        'Google made no picture for this prompt'
      )
    }
    await expect(gemini.generate('x', '1:1', KEY)).rejects.toThrow(
      'Google answered without a picture'
    )
  })

  test('Imagen 4 is the other choice: its own endpoint and the nearest shape it makes', async () => {
    const sent = serve(() =>
      Response.json({ predictions: [{ bytesBase64Encoded: fromUint8Array(PICTURE) }] })
    )
    expect(await imagen.generate('a red door', '3:2', KEY)).toEqual(PICTURE)
    expect(sent[0]?.url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/imagen-4.0-generate-001:predict'
    )
    expect(headersOf(sent[0]).get('x-goog-api-key')).toBe(KEY)
    expect(sent[0]?.url).not.toContain(KEY)
    expect(bodyOf(sent[0])).toEqual({
      instances: [{ prompt: 'a red door' }],
      parameters: { sampleCount: 1, aspectRatio: '4:3' }
    })
  })

  test('an unknown key and a forbidden one are auth failures, for either model', async () => {
    const unknownKey = () =>
      Response.json(
        { error: { message: 'API key not valid', details: [{ reason: 'API_KEY_INVALID' }] } },
        { status: 400 }
      )
    const forbidden = () => Response.json({ error: { message: 'Forbidden' } }, { status: 403 })
    serve(unknownKey, forbidden, unknownKey, forbidden)
    for (const google of [gemini, gemini, imagen, imagen]) {
      await expect(google.generate('x', '1:1', KEY)).rejects.toBeInstanceOf(
        ImageGenerationAuthError
      )
    }
  })

  test('Imagen on a key without billing quotes Google’s refusal', async () => {
    serve(() =>
      Response.json(
        { error: { message: 'Imagen API is only accessible to billed users at this time.' } },
        { status: 400 }
      )
    )
    await expect(imagen.generate('x', '1:1', KEY)).rejects.toThrow(
      'Google refused the request (400): Imagen API is only accessible to billed users'
    )
  })

  test('Imagen: a filtered prompt and an answer that is not JSON bring no picture', async () => {
    serve(
      () => Response.json({}),
      () => new Response('not json')
    )
    await expect(imagen.generate('x', '1:1', KEY)).rejects.toThrow(
      'Google made no picture for this prompt'
    )
    await expect(imagen.generate('x', '1:1', KEY)).rejects.toThrow(
      'Google answered without a picture'
    )
  })
})

describe('Recraft', () => {
  const recraft = getImageProvider('recraft')

  test('asks for a linked picture and downloads it from Recraft’s own host', async () => {
    const sent = serve(
      () => Response.json({ data: [{ url: 'https://img.recraft.ai/a.png' }] }),
      () => pictureFrom('https://img.recraft.ai/a.png')
    )
    expect(await recraft.generate('a red door', '16:9', KEY)).toEqual(PICTURE)
    expect(sent[0]?.url).toBe('https://external.api.recraft.ai/v1/images/generations')
    expect(headersOf(sent[0]).get('authorization')).toBe(`Bearer ${KEY}`)
    expect(bodyOf(sent[0])).toEqual({
      prompt: 'a red door',
      size: '1820x1024',
      n: 1,
      response_format: 'url'
    })
    expect(sent[1]?.url).toBe('https://img.recraft.ai/a.png')
    expect(headersOf(sent[1]).get('authorization')).toBeNull()
  })

  test('never downloads from another host, over http, or after a redirect elsewhere', async () => {
    const sent = serve(
      () => Response.json({ data: [{ url: 'https://example.com/a.png' }] }),
      () => Response.json({ data: [{ url: 'http://img.recraft.ai/a.png' }] }),
      () => Response.json({ data: [{ url: 'https://img.recraft.ai/a.png' }] }),
      () => pictureFrom('https://example.com/a.png')
    )
    await expect(recraft.generate('x', '1:1', KEY)).rejects.toThrow('somewhere else')
    await expect(recraft.generate('x', '1:1', KEY)).rejects.toThrow('somewhere else')
    await expect(recraft.generate('x', '1:1', KEY)).rejects.toThrow('somewhere else')
    expect(sent.map((request) => new URL(request.url).hostname)).toEqual([
      'external.api.recraft.ai',
      'external.api.recraft.ai',
      'external.api.recraft.ai',
      'img.recraft.ai'
    ])
  })

  test('a refused key is an auth failure, and other JSON brings no picture', async () => {
    serve(
      () => Response.json({ code: 'not_authorized' }, { status: 401 }),
      () => Response.json({ images: [] })
    )
    await expect(recraft.generate('x', '1:1', KEY)).rejects.toBeInstanceOf(ImageGenerationAuthError)
    await expect(recraft.generate('x', '1:1', KEY)).rejects.toThrow(
      'Recraft answered without a picture'
    )
  })
})

describe('fal.ai', () => {
  const fal = getImageProvider('fal')

  test('asks FLUX schnell with its key header and downloads from fal’s hosts', async () => {
    const sent = serve(
      () => Response.json({ images: [{ url: 'https://v3.fal.media/files/a.png' }] }),
      () => pictureFrom('https://v3.fal.media/files/a.png')
    )
    expect(await fal.generate('a red door', '3:2', KEY)).toEqual(PICTURE)
    expect(sent[0]?.url).toBe('https://fal.run/fal-ai/flux/schnell')
    expect(headersOf(sent[0]).get('authorization')).toBe(`Key ${KEY}`)
    expect(bodyOf(sent[0])).toEqual({
      prompt: 'a red door',
      image_size: { width: 1536, height: 1024 },
      num_images: 1,
      enable_safety_checker: true
    })
  })

  test('never downloads from a host that only looks like fal’s', async () => {
    const sent = serve(() =>
      Response.json({ images: [{ url: 'https://fal.media.evil.test/a.png' }] })
    )
    await expect(fal.generate('x', '1:1', KEY)).rejects.toThrow('somewhere else')
    expect(sent).toHaveLength(1)
  })

  test('a refused key is an auth failure, and an answer that is not JSON brings no picture', async () => {
    serve(
      () => Response.json({ detail: 'Unauthorized' }, { status: 403 }),
      () => new Response('{"images": [')
    )
    await expect(fal.generate('x', '1:1', KEY)).rejects.toBeInstanceOf(ImageGenerationAuthError)
    await expect(fal.generate('x', '1:1', KEY)).rejects.toThrow('fal.ai answered without a picture')
  })
})

describe('picture hosts and refusals', () => {
  test('a picture is trusted only over https from the service’s own domain', () => {
    expect(trustedPictureURL('recraft', 'https://recraft.ai/a.png').hostname).toBe('recraft.ai')
    expect(trustedPictureURL('fal', 'https://fal.run/a.png').hostname).toBe('fal.run')
    expect(() => trustedPictureURL('recraft', 'https://evilrecraft.ai/a.png')).toThrow()
    expect(() => trustedPictureURL('recraft', 'https://recraft.ai.evil.test/a.png')).toThrow()
    expect(() => trustedPictureURL('fal', 'not a url')).toThrow()
    expect(() => trustedPictureURL('openai', 'https://api.openai.com/a.png')).toThrow()
  })

  test('a refusal quotes the message each service words it in', () => {
    expect(refusalDetail('{"error":{"message":"Nested"}}')).toBe('Nested')
    expect(refusalDetail('{"error":"Flat"}')).toBe('Flat')
    expect(refusalDetail('{"detail":"Detail"}')).toBe('Detail')
    expect(refusalDetail('  plain text  ')).toBe('plain text')
    expect(refusalDetail('x'.repeat(500))).toHaveLength(300)
  })
})
