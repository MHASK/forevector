/**
 * Forevector: the desktop window's interface scale steps, Figma's View › Interface scale: Make
 * larger goes to the next step up, Make smaller to the next step down, and both stop at the ends.
 */
export const INTERFACE_SCALE_STEPS = [
  25, 33, 50, 66, 80, 90, 100, 110, 120, 130, 140, 150, 175, 200, 250, 300, 400, 500
] as const

/** An interface scale, in percent. */
export type InterfaceScaleStep = (typeof INTERFACE_SCALE_STEPS)[number]

export const DEFAULT_INTERFACE_SCALE: InterfaceScaleStep = 100

const SMALLEST = INTERFACE_SCALE_STEPS[0]
const LARGEST = INTERFACE_SCALE_STEPS[INTERFACE_SCALE_STEPS.length - 1]

/** The first step above `current`, or the largest when none is. */
export function largerInterfaceScale(current: number): InterfaceScaleStep {
  return INTERFACE_SCALE_STEPS.find((step) => step > current) ?? LARGEST
}

/** The last step below `current`, or the smallest when none is. */
export function smallerInterfaceScale(current: number): InterfaceScaleStep {
  return INTERFACE_SCALE_STEPS.findLast((step) => step < current) ?? SMALLEST
}

/** The step nearest `percent`, the larger of two as near, as the Interface size picked before. */
export function nearestInterfaceScale(percent: number): InterfaceScaleStep {
  if (!Number.isFinite(percent)) return DEFAULT_INTERFACE_SCALE
  let nearest: InterfaceScaleStep = SMALLEST
  for (const step of INTERFACE_SCALE_STEPS) {
    if (Math.abs(step - percent) <= Math.abs(nearest - percent)) nearest = step
  }
  return nearest
}
