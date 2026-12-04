/**
 * Forevector: the agent pane beside Home's list, copied from Aura's panel on Home
 * (`lib/homeAuraPanel.ts`, `components/ui/resizable.tsx`): whether it is open and how wide,
 * remembered on this device, and the rules for where its toggle and shortcut take you.
 *
 * The state is one module-wide ref, so the toolbar's toggle, the layout and the shortcut share it
 * without props. The rules are pure, so tests read them without a DOM.
 */
import { matchesKeyboardEvent, type HotkeyChord } from '@tanstack/hotkeys'
import { useEventListener, useLocalStorage } from '@vueuse/core'
import { computed, ref, shallowRef } from 'vue'

import { IS_BROWSER } from '@open-pencil/core/constants'

import { homeLocation } from '@/app/home/location'
import { activeTab, createHomeTab } from '@/app/tabs'

export const AGENT_PANE_KEY = 'forevector:home-agent-pane'
export const AGENT_PANE_MIN = 320
export const AGENT_PANE_MAX = 720
export const AGENT_PANE_DEFAULT_WIDTH = 420
/** The narrowest Home's own list may get while the pane is open. */
export const AGENT_PANE_BODY_MIN = 360
/** Arrow keys move the divider this far; with Shift, `AGENT_PANE_STEP_LARGE`. */
export const AGENT_PANE_STEP = 8
export const AGENT_PANE_STEP_LARGE = 40
/** Shows or hides the pane on Home, and from anywhere else opens Home with it. */
export const AGENT_PANE_SHORTCUT: HotkeyChord = 'Mod+Alt+Shift+A'

export interface AgentPaneState {
  open: boolean
  width: number
}

export const AGENT_PANE_DEFAULT: Readonly<AgentPaneState> = {
  open: true,
  width: AGENT_PANE_DEFAULT_WIDTH
}

export function clampSize(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function clampWidth(width: number): number {
  return clampSize(width, AGENT_PANE_MIN, AGENT_PANE_MAX)
}

/**
 * A stored layout. Anything unreadable (absent, hand-edited, from an older build) falls back field
 * by field to the default, and the width is clamped so a stored value cannot put the pane outside
 * this build's bounds.
 */
export function parsePaneState(raw: string | null): AgentPaneState {
  if (!raw) return { ...AGENT_PANE_DEFAULT }
  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object') return { ...AGENT_PANE_DEFAULT }
    const { open, width } = value as Partial<Record<keyof AgentPaneState, unknown>>
    return {
      open: typeof open === 'boolean' ? open : AGENT_PANE_DEFAULT.open,
      width:
        typeof width === 'number' && Number.isFinite(width)
          ? clampWidth(width)
          : AGENT_PANE_DEFAULT.width
    }
  } catch {
    return { ...AGENT_PANE_DEFAULT }
  }
}

export function serializePaneState(state: AgentPaneState): string {
  return JSON.stringify({ open: state.open, width: clampWidth(state.width) })
}

/**
 * The pane's widest, bounded by the row it sits in, so the list beside it always keeps `bodyMin`.
 * `max` stands until the row is measured (0 on the first paint): clamping against a width nobody
 * measured yet would collapse the pane for one frame.
 */
export function fitMax(containerWidth: number, bodyMin: number, min: number, max: number): number {
  if (containerWidth <= 0) return max
  return Math.max(min, Math.min(max, containerWidth - bodyMin))
}

/**
 * Where the divider goes for a key, or null when the key does not move it: arrows step (Shift
 * steps further), Home and End go to the bounds. The pane is on the trailing edge, so the arrow
 * toward the list widens it; in a right-to-left layout the arrows swap.
 */
export function paneKeyWidth(
  key: string,
  shift: boolean,
  width: number,
  min: number,
  max: number,
  rtl = false
): number | null {
  const step = shift ? AGENT_PANE_STEP_LARGE : AGENT_PANE_STEP
  const wider = rtl ? 'ArrowRight' : 'ArrowLeft'
  const narrower = rtl ? 'ArrowLeft' : 'ArrowRight'
  let next: number | null = null
  if (key === wider) next = width + step
  else if (key === narrower) next = width - step
  else if (key === 'Home') next = min
  else if (key === 'End') next = max
  return next === null ? null : clampSize(next, min, max)
}

/**
 * What the toggle and the shortcut do from where the person is: away from Home they open Home
 * with the pane, a door to the agent from anywhere rather than a switch that only works on one
 * page; on Home they show or hide it.
 */
export type AgentPaneAction = 'open-on-home' | 'open' | 'close'

export function agentPaneAction(onHome: boolean, shown: boolean): AgentPaneAction {
  if (!onHome) return 'open-on-home'
  return shown ? 'close' : 'open'
}

const stored = IS_BROWSER
  ? useLocalStorage<AgentPaneState>(
      AGENT_PANE_KEY,
      { ...AGENT_PANE_DEFAULT },
      {
        serializer: { read: parsePaneState, write: serializePaneState },
        writeDefaults: false
      }
    )
  : ref<AgentPaneState>({ ...AGENT_PANE_DEFAULT })

/** Whether the pane is open. */
export const agentPaneShown = computed(() => stored.value.open)
/** The width the person chose; the layout shows less when the window is too narrow for it. */
export const agentPaneWidth = computed(() => stored.value.width)
/** Bumped by every door to the agent, to put the cursor in the pane's composer. */
export const agentPaneFocus = shallowRef(0)

/** How many layouts with the pane are on screen; Home counts as Home while one is. */
const mountedLayouts = shallowRef(0)

function update(next: Partial<AgentPaneState>): void {
  const merged = { ...stored.value, ...next }
  stored.value = { ...merged, width: clampWidth(merged.width) }
}

export function setAgentPaneOpen(open: boolean): void {
  update({ open })
}

export function setAgentPaneWidth(width: number): void {
  update({ width })
}

/** Called by the layout as it shows and goes, so the toggle knows whether Home is in front. */
export function trackAgentPaneLayout(): () => void {
  mountedLayouts.value++
  return () => {
    mountedLayouts.value--
  }
}

function onHome(): boolean {
  return activeTab.value?.kind === 'home' && mountedLayouts.value > 0
}

/** Every door to the agent: the pane open, on Home, the cursor in its composer. */
export function revealAgentPane(): void {
  if (!onHome()) {
    createHomeTab()
    const { kind } = homeLocation.value
    if (kind !== 'recent' && kind !== 'shared') homeLocation.value = { kind: 'recent' }
  }
  setAgentPaneOpen(true)
  agentPaneFocus.value++
}

/** The toolbar's switch and the shortcut. */
export function toggleAgentPane(): void {
  const action = agentPaneAction(onHome(), agentPaneShown.value)
  if (action === 'close') setAgentPaneOpen(false)
  else revealAgentPane()
}

// The shortcut works from every tab, so it listens on the window rather than in Home.
if (IS_BROWSER) {
  useEventListener(
    window,
    'keydown',
    (event: KeyboardEvent) => {
      if (event.repeat || !matchesKeyboardEvent(event, AGENT_PANE_SHORTCUT)) return
      event.preventDefault()
      event.stopPropagation()
      toggleAgentPane()
    },
    { capture: true }
  )
}
