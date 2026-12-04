/**
 * Forevector: a Key/Gamepad trigger's keys, which a file keeps as the browser's key codes, held
 * together: modifiers first, then the key.
 */

const MODIFIERS: ReadonlyMap<number, string> = new Map([
  [16, 'Shift'],
  [17, 'Ctrl'],
  [18, 'Alt'],
  [91, 'Meta'],
  [93, 'Meta']
])

const NAMED: ReadonlyMap<number, string> = new Map([
  [8, 'Backspace'],
  [9, 'Tab'],
  [13, 'Enter'],
  [27, 'Esc'],
  [32, 'Space'],
  [33, 'PageUp'],
  [34, 'PageDown'],
  [35, 'End'],
  [36, 'Home'],
  [37, '←'],
  [38, '↑'],
  [39, '→'],
  [40, '↓'],
  [46, 'Delete']
])

/** The name a key code reads as. */
export function keyName(code: number): string {
  const named = MODIFIERS.get(code) ?? NAMED.get(code)
  if (named) return named
  if ((code >= 48 && code <= 57) || (code >= 65 && code <= 90)) return String.fromCharCode(code)
  if (code >= 112 && code <= 123) return `F${code - 111}`
  return `#${code}`
}

/** The keys a trigger waits for, as one shortcut reads: `Shift+A`. */
export function keysLabel(codes: readonly number[]): string {
  return codes.map(keyName).join('+')
}

/** The key codes a key press holds: its modifiers, then the key itself unless it is one. */
export function keyCodesOf(event: KeyboardEvent): number[] {
  const codes: number[] = []
  if (event.shiftKey) codes.push(16)
  if (event.ctrlKey) codes.push(17)
  if (event.altKey) codes.push(18)
  if (event.metaKey) codes.push(91)
  // oxlint-disable-next-line typescript/no-deprecated -- files keep the legacy key code.
  const code = event.keyCode
  if (!MODIFIERS.has(code)) codes.push(code)
  return codes
}

/** Whether a key press holds exactly the keys a trigger waits for. */
export function keysMatch(codes: readonly number[], event: KeyboardEvent): boolean {
  const pressed = keyCodesOf(event)
  const wanted = codes.map((code) => (code === 93 ? 91 : code))
  return pressed.length === wanted.length && wanted.every((code) => pressed.includes(code))
}
