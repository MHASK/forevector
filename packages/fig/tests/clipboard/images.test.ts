import { describe, expect, it } from 'bun:test'

import { clipboardImages, embedClipboardImages } from '@open-pencil/fig/clipboard'
import type { NodeChange } from '@open-pencil/kiwi/fig/codec'
import { computeImageHash } from '@open-pencil/scene-graph/images'

// Forevector: a paste reads back the images a copy carries.
describe('clipboardImages', () => {
  it('returns the images a copy embedded, under the names its paints use', () => {
    const bytes = new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4])
    const hash = computeImageHash(bytes)
    const changes = [
      {
        guid: { sessionID: 0, localID: 10 },
        type: 'RECTANGLE',
        fillPaints: [
          { type: 'IMAGE', image: { hash } },
          { type: 'IMAGE', image: { hash } }
        ]
      }
    ] as unknown as NodeChange[]
    const blobs: Uint8Array[] = []
    embedClipboardImages(changes, blobs, new Map([[hash, bytes]]))

    expect(blobs).toHaveLength(1)
    expect(clipboardImages(changes, blobs)).toEqual(new Map([[hash, bytes]]))
  })

  it('skips references without a blob', () => {
    const changes = [
      {
        guid: { sessionID: 0, localID: 10 },
        type: 'RECTANGLE',
        fillPaints: [{ type: 'IMAGE', image: { hash: 'ab' } }]
      }
    ] as unknown as NodeChange[]
    expect(clipboardImages(changes, []).size).toBe(0)
  })
})
