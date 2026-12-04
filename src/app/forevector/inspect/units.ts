/**
 * The units Dev Mode's Inspect tab writes lengths in, as Figma's code settings offer them: pixels,
 * or rem over a base the person sets in the panel's menu. Kept on the device, as a viewing choice.
 */
import { useLocalStorage } from '@vueuse/core'
import { computed } from 'vue'

export type InspectUnit = 'px' | 'rem'

export interface InspectUnits {
  unit: InspectUnit
  /** Pixels in one rem. */
  remBase: number
}

export const DEFAULT_REM_BASE = 16
const MIN_REM_BASE = 1
const MAX_REM_BASE = 256

const storedUnit = useLocalStorage<InspectUnit>('forevector:inspect-unit', 'px')
const storedRemBase = useLocalStorage('forevector:inspect-rem-base', DEFAULT_REM_BASE)

/** The units the Inspect tab and Copy as CSS write in now. */
export const inspectUnits = computed<InspectUnits>(() => ({
  unit: storedUnit.value === 'rem' ? 'rem' : 'px',
  remBase: clampRemBase(storedRemBase.value)
}))

export function setInspectUnit(unit: InspectUnit): void {
  storedUnit.value = unit
}

export function setRemBase(base: number): void {
  storedRemBase.value = clampRemBase(base)
}

export function clampRemBase(base: number): number {
  if (!Number.isFinite(base)) return DEFAULT_REM_BASE
  return Math.min(MAX_REM_BASE, Math.max(MIN_REM_BASE, base))
}

/** A number as code writes it: at most two decimals, no trailing zeros, no negative zero. */
export function formatNumber(value: number, decimals = 2): string {
  const rounded = Number(value.toFixed(decimals))
  return String(Object.is(rounded, -0) ? 0 : rounded)
}

/** A length in canvas pixels, in the chosen unit: `24px`, or `1.5rem` over a base of 16. */
export function formatLength(px: number, units: InspectUnits): string {
  if (units.unit === 'rem') {
    const rem = px / units.remBase
    return rem === 0 ? '0' : `${formatNumber(rem, 4)}rem`
  }
  return `${formatNumber(px)}px`
}

/** A pixel length on its own, not part of a name such as `--space-4px`. */
const PX_LENGTH = /(?<![\w.-])(-?\d*\.?\d+(?:e-?\d+)?)px\b/g

/**
 * CSS with its pixel lengths in the chosen unit. Pixels stay as they are; rem divides each by the
 * base. Variable references and other units are left alone.
 */
export function convertCSSLengths(css: string, units: InspectUnits): string {
  if (units.unit === 'px') return css
  return css.replace(PX_LENGTH, (_, value: string) => formatLength(Number(value), units))
}
