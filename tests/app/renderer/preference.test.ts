import { describe, expect, test } from 'bun:test'

import { resolveRenderer } from '@/app/forevector/renderer/preference'

describe('renderer preference', () => {
  test('Auto stays Classic, whatever the device has', () => {
    expect(resolveRenderer(null, 'auto', 'webgpu')).toBe('classic')
    expect(resolveRenderer(null, 'auto', 'unknown')).toBe('classic')
    expect(resolveRenderer(null, 'auto', 'none')).toBe('classic')
  })

  test('GPU picked draws with the GPU where the device has WebGPU or WebGL2, or is still to be tried', () => {
    expect(resolveRenderer(null, 'gpu', 'webgpu')).toBe('gpu')
    expect(resolveRenderer(null, 'gpu', 'webgl2')).toBe('gpu')
    expect(resolveRenderer(null, 'gpu', 'unknown')).toBe('gpu')
  })

  test('GPU picked falls back to Classic where the device has neither, or it did not start', () => {
    expect(resolveRenderer(null, 'gpu', 'none')).toBe('classic')
    expect(resolveRenderer('gpu', 'classic', 'none')).toBe('classic')
  })

  test('the address overrides the pick', () => {
    expect(resolveRenderer('gpu', 'classic', 'webgl2')).toBe('gpu')
    expect(resolveRenderer('classic', 'gpu', 'webgpu')).toBe('classic')
  })
})
