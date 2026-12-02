import { describe, expect, test } from 'bun:test'

import { assembleCloudDocument, splitCloudDocument } from '#cloud/client'
import { strToU8, unzipSync, zipSync } from 'fflate'

describe('documents split for Cloud', () => {
  const image = new Uint8Array(4096).map((_, index) => index % 251)
  const meta = strToU8('{"file_name":"Doc"}')
  const file = zipSync({
    'canvas.fig': [strToU8('fig-kiwi'), { level: 0 }],
    'meta.json': meta,
    'images/abc123': [image, { level: 0 }]
  })

  test('take the images as views of the file and keep the rest in a lean archive', async () => {
    const { lean, images } = await splitCloudDocument(file)

    expect(images.map(({ name }) => name)).toEqual(['abc123'])
    expect(images[0]?.bytes).toEqual(image)
    expect(images[0]?.bytes.buffer).toBe(file.buffer)
    expect(unzipSync(lean)).toEqual({ 'canvas.fig': strToU8('fig-kiwi'), 'meta.json': meta })
  })

  test('open whole again with their images back in place', async () => {
    const { lean, images } = await splitCloudDocument(file)
    expect(unzipSync(await assembleCloudDocument(lean, images))).toEqual(unzipSync(file))
  })

  describe('with video clips', () => {
    const clip = new Uint8Array(8192).map((_, index) => (index * 7) % 253)
    const withClip = zipSync({
      'canvas.fig': [strToU8('fig-kiwi'), { level: 0 }],
      'images/abc123': [image, { level: 0 }],
      'videos/def456': [clip, { level: 0 }]
    })

    test('store clips apart as images are, under names that tell them from images', async () => {
      const { lean, images } = await splitCloudDocument(withClip)

      expect(images.map(({ name }) => name).toSorted()).toEqual(['abc123', 'video.def456'])
      expect(images.find(({ name }) => name === 'video.def456')?.bytes).toEqual(clip)
      expect(Object.keys(unzipSync(lean))).toEqual(['canvas.fig'])
    })

    test('open whole again with each clip back under videos/', async () => {
      const { lean, images } = await splitCloudDocument(withClip)
      expect(unzipSync(await assembleCloudDocument(lean, images))).toEqual(unzipSync(withClip))
    })

    test('keep an image whose name could pass for a clip inside the file', async () => {
      const lookalike = zipSync({
        'canvas.fig': [strToU8('fig-kiwi'), { level: 0 }],
        'images/video.def456': [image, { level: 0 }]
      })
      const { lean, images } = await splitCloudDocument(lookalike)

      expect(images).toEqual([])
      expect(unzipSync(await assembleCloudDocument(lean, images))).toEqual(unzipSync(lookalike))
    })
  })
})
