import { describe, expect, test } from 'bun:test'

import { AGENT_SCAN_STILL, agentScanFrame } from '@/app/forevector/character/agent-scan'
import { rowsFor, text, type Frame, type Size } from '@/app/forevector/character/ascii'
import { EMPTY_CANVAS_STILL, emptyCanvasFrame } from '@/app/forevector/character/empty-canvas'

const SECONDS = Array.from({ length: 120 }, (_, i) => i * 0.13)
const sized = (frame: Frame, cols: number): Size => ({
  cols,
  rows: rowsFor(cols, frame.aspect ?? 2.5),
  label: 1.6
})

describe('the Agent scan', () => {
  test('keeps every frame of its loop on its grid, at any width', () => {
    for (const cols of [48, 72, 110]) {
      const size = sized(agentScanFrame, cols)
      for (const t of SECONDS) {
        const g = agentScanFrame(t, size)
        expect(g.w).toBe(cols)
        expect(g.ch.length).toBe(cols * size.rows)
      }
    }
  })

  test('holds a resolved card as its still, unchanged while it holds', () => {
    const size = sized(agentScanFrame, 64)
    const still = text(agentScanFrame(AGENT_SCAN_STILL, size))
    expect(still).toContain('Start trial')
    expect(text(agentScanFrame(AGENT_SCAN_STILL + 1, size))).toBe(still)
  })
})

describe('the empty canvas', () => {
  test('names the frame it drew and its size in its still', () => {
    const frame = emptyCanvasFrame('Frame 1')
    const still = text(frame(EMPTY_CANVAS_STILL, sized(frame, 80)))
    expect(still).toContain('Frame 1')
    expect(still).toContain('W 250  H 120')
  })

  test('keeps every frame of its loop on its grid', () => {
    const frame = emptyCanvasFrame('Frame 1')
    const size = sized(frame, 70)
    for (const t of SECONDS) expect(frame(t, size).ch.length).toBe(70 * size.rows)
  })
})
