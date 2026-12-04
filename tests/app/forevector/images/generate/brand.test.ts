import { afterEach, describe, expect, spyOn, test } from 'bun:test'

import { fromUint8Array } from 'js-base64'

import { fetchStub } from '@open-pencil/test-support/fetch'

import { emptyBrand } from '@/app/forevector/canvas/brand/schema'
import { brand } from '@/app/forevector/canvas/brand/store'
import {
  brandAspect,
  brandImageAspects,
  brandImagePrompt,
  hasImageryGuidance,
  type BrandImagery
} from '@/app/forevector/images/generate/brand'
import { generateWithBrand } from '@/app/forevector/images/generate/generator'
import { getImageProvider } from '@/app/forevector/images/generate/providers'

const IMAGERY: BrandImagery = {
  prompt: 'Warm film photography, soft daylight.',
  style: 'muted earth tones',
  do: ['real people', 'natural light'],
  dont: ['stock clichés', 'text in the picture'],
  ratios: ['16:9', '4/3', 'square?', '1x1', '16:9']
}

afterEach(() => {
  brand.value = null
})

describe('the brand kit in a prompt', () => {
  test('starts with the brand’s words, then the request, style, dos, and don’ts', () => {
    expect(brandImagePrompt(' a red door ', IMAGERY, 1000)).toBe(
      [
        'Warm film photography, soft daylight. a red door',
        'Style: muted earth tones',
        'Do: real people; natural light',
        'Avoid: stock clichés; text in the picture'
      ].join('\n')
    )
  })

  test('a short limit drops the guidance before the request', () => {
    const asked = 'Warm film photography, soft daylight. a red door'
    expect(brandImagePrompt('a red door', IMAGERY, asked.length + 30)).toBe(
      `${asked}\nStyle: muted earth tones`
    )
    expect(brandImagePrompt('a red door', IMAGERY, 20)).toBe(asked.slice(0, 20))
  })

  test('without a brand kit the prompt is the request alone', () => {
    expect(brandImagePrompt('  a red door ', null, 1000)).toBe('a red door')
    expect(hasImageryGuidance(null)).toBe(false)
    expect(hasImageryGuidance(emptyBrand().imagery)).toBe(false)
    expect(hasImageryGuidance(IMAGERY)).toBe(true)
  })
})

describe('the brand kit’s ratios', () => {
  test('are read as the shapes services make, once each, in the brand’s order', () => {
    expect(brandImageAspects(IMAGERY)).toEqual(['16:9', '4:3', '1:1'])
    expect(brandImageAspects({ ...IMAGERY, ratios: ['21:9', '5:4'] })).toEqual(['16:9', '4:3'])
    expect(brandImageAspects(null)).toEqual([])
  })

  test('narrow a shape to the nearest the brand allows', () => {
    const allowed = { ...IMAGERY, ratios: ['16:9', '1:1'] }
    expect(brandAspect('3:2', allowed)).toBe('16:9')
    expect(brandAspect('3:4', allowed)).toBe('1:1')
    expect(brandAspect('1:1', allowed)).toBe('1:1')
    expect(brandAspect('9:16', null)).toBe('9:16')
  })
})

describe('a generation follows the open brand kit', () => {
  test('the service is sent the brand’s prompt and one of its ratios', async () => {
    brand.value = { ...emptyBrand('Test'), imagery: { ...emptyBrand().imagery, ...IMAGERY } }
    const bodies: unknown[] = []
    const picture = new Uint8Array([0x89, 0x50, 0x4e, 0x47])
    const spy = spyOn(globalThis, 'fetch').mockImplementation(
      fetchStub(async (_, init) => {
        bodies.push(JSON.parse(typeof init?.body === 'string' ? init.body : 'null'))
        return Response.json({ data: [{ b64_json: fromUint8Array(picture) }] })
      })
    )
    try {
      const image = await generateWithBrand(getImageProvider('openai'), 'test-key', {
        prompt: 'a red door',
        aspect: '9:16'
      })
      expect(image.provider).toBe('OpenAI')
      expect(image.prompt.startsWith('Warm film photography, soft daylight. a red door')).toBe(true)
      expect(bodies[0]).toMatchObject({ prompt: image.prompt, size: '1024x1024' })
    } finally {
      spy.mockRestore()
    }
  })
})
