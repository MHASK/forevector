/**
 * Forevector: the letters in an avatar with no picture, Aura's one answer app-wide (aura-shared
 * `monogram.ts`), copied as it is: up to two characters for a person, first and last initial, or
 * the first two letters of a one-word name; split by code point, so a name opening with an emoji
 * never shows half of one; an email or `user@agent` id read by the part before the `@`; `?` for no
 * name at all.
 */

const UNKNOWN = '?'

/** The name split by code point, never by code unit. */
function codePoints(text: string): string[] {
  return Array.from(text)
}

/** The word parts a monogram is built from: no `@host`, split on separators, letters and digits. */
function nameParts(raw: string | null | undefined): string[] {
  const trimmed = (raw ?? '').trim()
  if (!trimmed) return []
  const at = trimmed.indexOf('@')
  const base = at > 0 ? trimmed.slice(0, at) : trimmed
  return base
    .split(/[\s._\-/\\]+/u)
    .map((part) =>
      codePoints(part)
        .filter((c) => /[\p{L}\p{N}]/u.test(c))
        .join('')
    )
    .filter((part) => part !== '')
}

/** Up to two characters standing for a person: "Ada Lovelace" is AL, "grace" GR, "mo@x.com" MO. */
export function monogram(name: string | null | undefined, empty = UNKNOWN): string {
  const parts = nameParts(name)
  const first = parts.at(0)
  const last = parts.at(-1)
  if (first === undefined || last === undefined) return empty
  const letters =
    parts.length === 1
      ? codePoints(first).slice(0, 2)
      : [codePoints(first).at(0), codePoints(last).at(0)]
  // Uppercasing can lengthen a character in some scripts (ß is SS), so clamp afterwards.
  return codePoints(letters.join('').toUpperCase()).slice(0, 2).join('')
}
