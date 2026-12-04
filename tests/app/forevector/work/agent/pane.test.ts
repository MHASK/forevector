import { describe, expect, test } from 'bun:test'

import {
  AGENT_PANE_BODY_MIN,
  AGENT_PANE_DEFAULT,
  AGENT_PANE_MAX,
  AGENT_PANE_MIN,
  AGENT_PANE_STEP,
  AGENT_PANE_STEP_LARGE,
  agentPaneAction,
  clampSize,
  fitMax,
  paneKeyWidth,
  parsePaneState,
  serializePaneState
} from '@/app/forevector/work/agent/pane'

describe('the agent pane', () => {
  test('opens by default at 420 wide', () => {
    expect(AGENT_PANE_DEFAULT).toEqual({ open: true, width: 420 })
    expect(parsePaneState(null)).toEqual({ open: true, width: 420 })
  })

  test('reads back what it saved, and keeps a width in its range', () => {
    expect(parsePaneState(serializePaneState({ open: false, width: 500 }))).toEqual({
      open: false,
      width: 500
    })
    expect(parsePaneState(JSON.stringify({ open: true, width: 2000 })).width).toBe(AGENT_PANE_MAX)
    expect(parsePaneState(JSON.stringify({ open: true, width: 10 })).width).toBe(AGENT_PANE_MIN)
  })

  test('falls back to the default for a broken or foreign value', () => {
    expect(parsePaneState('{not json')).toEqual(AGENT_PANE_DEFAULT)
    expect(parsePaneState('42')).toEqual(AGENT_PANE_DEFAULT)
    expect(parsePaneState(JSON.stringify({ open: 'yes', width: 'wide' }))).toEqual(
      AGENT_PANE_DEFAULT
    )
  })

  test('clamps a size between its bounds', () => {
    expect(clampSize(100, 320, 720)).toBe(320)
    expect(clampSize(500, 320, 720)).toBe(500)
    expect(clampSize(900, 320, 720)).toBe(720)
  })

  test('leaves the list at least 360 wide, but never goes under its own minimum', () => {
    const fit = (row: number) => fitMax(row, AGENT_PANE_BODY_MIN, AGENT_PANE_MIN, AGENT_PANE_MAX)
    expect(fit(1600)).toBe(AGENT_PANE_MAX)
    expect(fit(1000)).toBe(640)
    expect(fit(500)).toBe(AGENT_PANE_MIN)
    // Not measured yet: the pane keeps its own maximum.
    expect(fit(0)).toBe(AGENT_PANE_MAX)
  })

  test('widens toward the list with the arrow keys, more with Shift, and jumps with Home and End', () => {
    const key = (name: string, shift = false, rtl = false) =>
      paneKeyWidth(name, shift, 420, AGENT_PANE_MIN, 600, rtl)
    expect(key('ArrowLeft')).toBe(420 + AGENT_PANE_STEP)
    expect(key('ArrowRight')).toBe(420 - AGENT_PANE_STEP)
    expect(key('ArrowLeft', true)).toBe(420 + AGENT_PANE_STEP_LARGE)
    expect(key('Home')).toBe(AGENT_PANE_MIN)
    expect(key('End')).toBe(600)
    expect(key('Enter')).toBeNull()
  })

  test('swaps the arrows in a mirrored layout, where the pane is on the left', () => {
    expect(paneKeyWidth('ArrowRight', false, 420, AGENT_PANE_MIN, 600, true)).toBe(
      420 + AGENT_PANE_STEP
    )
    expect(paneKeyWidth('ArrowLeft', false, 420, AGENT_PANE_MIN, 600, true)).toBe(
      420 - AGENT_PANE_STEP
    )
  })

  test('opens on Home from elsewhere, and toggles on Home', () => {
    expect(agentPaneAction(false, true)).toBe('open-on-home')
    expect(agentPaneAction(false, false)).toBe('open-on-home')
    expect(agentPaneAction(true, true)).toBe('close')
    expect(agentPaneAction(true, false)).toBe('open')
  })
})
