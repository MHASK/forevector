import { afterEach, describe, expect, test } from 'bun:test'

import type { VideoReader } from '@open-pencil/core'
import { FigmaAPI } from '@open-pencil/core/figma-api'
import { ALL_TOOLS, setVideoFillReader } from '@open-pencil/core/tools'
import { SceneGraph } from '@open-pencil/scene-graph'
import { computeImageHash } from '@open-pencil/scene-graph/images'
import { expectDefined, expectFills } from '@open-pencil/test-support/assert'

/** An MP4's first box header and a PNG signature: enough bytes to store and hash. */
const CLIP = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d])
const POSTER = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const FRAME = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1])

const tool = expectDefined(
  ALL_TOOLS.find((t) => t.name === 'set_video_fill'),
  'set_video_fill tool'
)

function setup() {
  const graph = new SceneGraph()
  const figma = new FigmaAPI(graph)
  const node = graph.createNode('RECTANGLE', graph.getPages()[0].id, { width: 160, height: 90 })
  return { graph, figma, id: node.id }
}

/** A reader that answers with a 1280 × 720 clip whose first frame is FRAME. */
const reader: VideoReader = {
  read: async () => ({ width: 1280, height: 720, duration: 4, poster: FRAME })
}

afterEach(() => setVideoFillReader(null))

describe('set_video_fill tool', () => {
  test('fills a layer with the clip and the poster frame passed with it', async () => {
    const { graph, figma, id } = setup()
    const result = (await tool.execute(figma, {
      id,
      video_data: CLIP.toBase64(),
      poster_data: `data:image/png;base64,${POSTER.toBase64()}`,
      scale_mode: 'FIT'
    })) as { videoHash: string; imageHash: string; scaleMode: string }

    expect(result).toMatchObject({
      videoHash: computeImageHash(CLIP),
      imageHash: computeImageHash(POSTER),
      scaleMode: 'FIT'
    })
    const fills = expectFills(expectDefined(graph.getNode(id), 'video layer').fills)
    expect(fills).toEqual([
      expect.objectContaining({
        type: 'VIDEO',
        videoHash: result.videoHash,
        imageHash: result.imageHash,
        imageScaleMode: 'FIT'
      })
    ])
    expect(graph.images.get(result.videoHash)).toEqual(CLIP)
    expect(graph.images.get(result.imageHash)).toEqual(POSTER)
  })

  test('draws the poster from the clip’s first frame with the host’s reader', async () => {
    setVideoFillReader(reader)
    const { graph, figma, id } = setup()
    const result = (await tool.execute(figma, { id, video_data: CLIP.toBase64() })) as {
      imageHash: string
      scaleMode: string
      videoSize: { width: number; height: number }
    }
    expect(result.scaleMode).toBe('FILL')
    expect(result.videoSize).toEqual({ width: 1280, height: 720 })
    expect(graph.images.get(result.imageHash)).toEqual(FRAME)
  })

  test('asks for a poster where no reader can draw one', async () => {
    const { graph, figma, id } = setup()
    const result = (await tool.execute(figma, { id, video_data: CLIP.toBase64() })) as {
      error: string
    }
    expect(result.error).toContain('pass poster_data')
    expect(graph.getNode(id)?.fills.map((fill) => fill.type)).not.toContain('VIDEO')
  })

  test('refuses data that is neither Base64 nor a data URL, and unknown layers', async () => {
    const { figma, id } = setup()
    const bad = (await tool.execute(figma, {
      id,
      video_data: 'not base64!',
      poster_data: POSTER.toBase64()
    })) as { error: string }
    expect(bad.error).toBe('video_data is neither valid Base64 nor a data URL')
    const missing = (await tool.execute(figma, {
      id: 'nonexistent',
      video_data: CLIP.toBase64(),
      poster_data: POSTER.toBase64()
    })) as { error: string }
    expect(missing.error).toContain('not found')
  })
})
