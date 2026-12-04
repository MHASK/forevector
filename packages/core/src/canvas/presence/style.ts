import type { Vector } from '@open-pencil/scene-graph/primitives'

import { PRESENCE_BEVEL } from './bevel'
import type { PresenceBevel } from './shading'

/*
 * Forevector: how people's and agents' cursors look on the canvas: the pointer, the name label
 * that hangs off it, the cursor chat bubble, a remote selection, and the editing label on a
 * frame. Three directions were drawn side by side (scratchpad agents/FP/cursor-directions.png);
 * `DEFAULT_PRESENCE_STYLE` names the one in use, so trying another is a one-line change.
 */

/** The pointer's form: a filled dart, a hairline arrow, or a soft drop. */
export type PointerForm = 'dart' | 'hairline' | 'drop'

/** How an agent's pointer differs from a person's, keeping the same family. */
export type AgentPointer = 'hollow' | 'dashed' | 'square'

export interface PresenceStyle {
  readonly name: string
  /**
   * The semi-3D bevel the pointer, label, chat bubble and editing tab take in a person's colour,
   * with a layered shadow in place of the pointer's own; null draws them flat.
   */
  readonly bevel: PresenceBevel | null
  readonly pointer: {
    readonly form: PointerForm
    /** The light ring around the pointer, in screen pixels, so it reads on a dark canvas. */
    readonly ring: number
    /** A hairline pointer's stroke. */
    readonly stroke: number
    /** The soft shadow under the pointer and label, so it lifts off a light canvas. */
    readonly shadow: { readonly blur: number; readonly dy: number; readonly alpha: number }
    /** The tight contact shadow right at the edge. */
    readonly contact: number
    readonly agent: AgentPointer
    /** It leans about its tip as it moves, and its label and chat bubble trail behind it. */
    readonly lean: boolean
  }
  readonly label: {
    /** Where the label's top-left corner sits from the pointer's tip. */
    readonly offset: Readonly<Vector>
    readonly height: number
    readonly paddingX: number
    /** Corner radius; `pill` rounds the ends fully. */
    readonly radius: number | 'pill'
    readonly fontSize: number
    readonly fontWeight: number
    readonly uppercase: boolean
    readonly letterSpacing: number
    /** Longer names end with an ellipsis. */
    readonly maxWidth: number
    /** The label grows out of the pointer as one shape, as the drop's capsule does. */
    readonly joined: boolean
  }
  readonly chat: {
    readonly radius: number
    readonly paddingX: number
    readonly paddingY: number
    readonly nameSize: number
    readonly fontSize: number
    readonly lineHeight: number
    readonly maxWidth: number
    readonly maxLines: number
  }
  readonly selection: { readonly width: number; readonly alpha: number; readonly dash: number }
  readonly editing: {
    /** The hairline round the frame someone edits in. */
    readonly outline: number
    readonly outlineAlpha: number
    readonly height: number
    readonly radius: number
    readonly fontSize: number
    readonly paddingX: number
  }
}

export const PRESENCE_STYLES = {
  /*
   * A: classic, refined. A crisp dart with a sharp tip on the hotspot, rounded wings and notch, a
   * white ring and a layered shadow; the name in a 6px-round label tucked under the dart's notch,
   * the same radius as the panel's controls. All of it in the controls' semi-3D bevel, in the
   * person's colour.
   */
  classic: {
    name: 'classic',
    bevel: PRESENCE_BEVEL,
    pointer: {
      form: 'dart',
      ring: 1.5,
      stroke: 0,
      shadow: { blur: 2.4, dy: 1.25, alpha: 0.32 },
      contact: 0.16,
      agent: 'hollow',
      lean: true
    },
    label: {
      offset: { x: 9.5, y: 15.5 },
      height: 20,
      paddingX: 7,
      radius: 6,
      fontSize: 11.5,
      fontWeight: 600,
      uppercase: false,
      letterSpacing: 0,
      maxWidth: 168,
      joined: false
    },
    chat: {
      radius: 10,
      paddingX: 10,
      paddingY: 7,
      nameSize: 10,
      fontSize: 12.5,
      lineHeight: 17,
      maxWidth: 236,
      maxLines: 4
    },
    selection: { width: 1.5, alpha: 0.95, dash: 0 },
    editing: { outline: 1, outlineAlpha: 0.9, height: 16, radius: 4, fontSize: 10.5, paddingX: 5 }
  },
  /*
   * B: hairline. An arrow drawn as three hairlines (↖) with a white halo, and the name as an
   * uppercase, letter-spaced tag hanging off the end of its shaft, square-cornered: the app's
   * ASCII and hairline character.
   */
  hairline: {
    name: 'hairline',
    bevel: null,
    pointer: {
      form: 'hairline',
      ring: 1.5,
      stroke: 1.5,
      shadow: { blur: 1.6, dy: 0.75, alpha: 0.28 },
      contact: 0,
      agent: 'dashed',
      lean: false
    },
    label: {
      offset: { x: 12, y: 12 },
      height: 17,
      paddingX: 5,
      radius: 2,
      fontSize: 10,
      fontWeight: 600,
      uppercase: true,
      letterSpacing: 0.7,
      maxWidth: 168,
      joined: false
    },
    chat: {
      radius: 3,
      paddingX: 8,
      paddingY: 6,
      nameSize: 9.5,
      fontSize: 12.5,
      lineHeight: 17,
      maxWidth: 236,
      maxLines: 4
    },
    selection: { width: 1, alpha: 1, dash: 0 },
    editing: { outline: 1, outlineAlpha: 1, height: 15, radius: 2, fontSize: 9.5, paddingX: 4 }
  },
  /*
   * C: soft and rounded. A drop with a sharp corner on the hotspot, and the name in a pill that
   * grows out of it as one capsule; idle, the pill folds back into the drop.
   */
  soft: {
    name: 'soft',
    bevel: null,
    pointer: {
      form: 'drop',
      ring: 1.75,
      stroke: 0,
      shadow: { blur: 3.2, dy: 1.5, alpha: 0.3 },
      contact: 0.12,
      agent: 'square',
      lean: false
    },
    label: {
      offset: { x: 1.5, y: 1.5 },
      height: 18,
      paddingX: 8,
      radius: 'pill',
      fontSize: 11.5,
      fontWeight: 600,
      uppercase: false,
      letterSpacing: 0,
      maxWidth: 168,
      joined: true
    },
    chat: {
      radius: 14,
      paddingX: 12,
      paddingY: 8,
      nameSize: 10,
      fontSize: 12.5,
      lineHeight: 17,
      maxWidth: 236,
      maxLines: 4
    },
    selection: { width: 2, alpha: 0.85, dash: 0 },
    editing: { outline: 1.5, outlineAlpha: 0.8, height: 18, radius: 9, fontSize: 11, paddingX: 7 }
  }
} as const satisfies Record<string, PresenceStyle>

export type PresenceStyleName = keyof typeof PRESENCE_STYLES

/** The direction cursors are drawn in. Change this one line to switch to another. */
export const DEFAULT_PRESENCE_STYLE: PresenceStyleName = 'classic'

let active: PresenceStyleName = DEFAULT_PRESENCE_STYLE

/** The style cursors are drawn in now. */
export function presenceStyle(): PresenceStyle {
  return PRESENCE_STYLES[active]
}

/** Draws cursors in another direction, as the comparison sheet does; null goes back to the default. */
export function setPresenceStyle(name: PresenceStyleName | null): void {
  active = name ?? DEFAULT_PRESENCE_STYLE
}
