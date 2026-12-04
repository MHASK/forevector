import { describe, expect, test } from 'bun:test'

import type { Fill } from '@open-pencil/scene-graph'

import { fitOf, withFit } from '@/components/fill-picker/fit'
import { fillMedia, fillMediaName, fillRowLayout } from '@/components/properties/paint/fill-row'

const black = { r: 0, g: 0, b: 0, a: 1 }
const image: Fill = { type: 'IMAGE', color: black, opacity: 1, visible: true, imageHash: 'a' }
const solid: Fill = { type: 'SOLID', color: black, opacity: 1, visible: true }
const names = { image: 'Image', video: 'Video' }

describe('fill row Fit segments', () => {
  test('reads no framing as Cover, the renderer’s Fill', () => {
    expect(fitOf(image)).toBe('FILL')
  })

  test('Contain is Fit, and choosing the framing it has changes nothing', () => {
    expect(withFit(image, 'FIT', null, null)?.imageScaleMode).toBe('FIT')
    expect(withFit({ ...image, imageScaleMode: 'FIT' }, 'FIT', null, null)).toBeNull()
  })

  test('a new crop starts from the Fill framing when both sizes are known', () => {
    const crop = withFit(image, 'CROP', { width: 200, height: 100 }, { width: 100, height: 100 })
    expect(crop?.imageScaleMode).toBe('CROP')
    expect(crop?.imageTransform).toBeDefined()
    expect(withFit(image, 'CROP', null, null)?.imageTransform).toBeUndefined()
  })
})

describe('fill row layout', () => {
  test('an image or video takes the image row, other paints the colour row', () => {
    expect(fillRowLayout(image, null, null)).toBe('MEDIA')
    expect(fillRowLayout({ ...image, type: 'VIDEO' }, null, null)).toBe('MEDIA')
    expect(fillRowLayout(solid, null, null)).toBe('PAINT')
  })

  test('only an image or clip has media to replace and frame, not a drawn frame', () => {
    expect(fillMedia(image, false)).toBe('IMAGE')
    expect(fillMedia(image, true)).toBeNull()
    expect(fillMedia(solid, false)).toBeNull()
  })

  test('names an image or clip by its kind, a solid by its colour', () => {
    expect(fillMediaName(image, null, null, names)).toBe('Image')
    expect(fillMediaName({ ...image, type: 'VIDEO' }, null, null, names)).toBe('Video')
    expect(fillMediaName(solid, null, null, names)).toBe('000000')
  })
})
