/**
 * The address of the Tomadora web app the editor opens files in, from the `tomadora.appUrl`
 * setting. Plain http is for an app on this computer only, as a dev server at
 * `http://localhost:1440`; anything else needs https. An address with a name and password in it
 * is refused rather than cleaned, so a typo never sends either along.
 */

/** Why an address cannot be used. */
export type AppURLProblem = 'empty' | 'invalid' | 'insecure' | 'refused'

export type AppURL =
  | {
      ok: true
      /** The address the frame loads, without a fragment. */
      url: string
      /** Its origin, the only one the editor's page may frame. */
      origin: string
    }
  | { ok: false; problem: AppURLProblem; given: string }

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/** Hosts this extension never loads, whatever the setting says. */
const REFUSED_HOSTS = ['openpencil.dev']

function isLoopback(hostname: string): boolean {
  return LOOPBACK_HOSTS.has(hostname) || hostname.endsWith('.localhost')
}

function isRefused(hostname: string): boolean {
  return REFUSED_HOSTS.some((host) => hostname === host || hostname.endsWith(`.${host}`))
}

/** Reads the setting's value as the address to frame. */
export function readAppURL(value: unknown): AppURL {
  const given = typeof value === 'string' ? value.trim() : ''
  if (given === '') return { ok: false, problem: 'empty', given }
  if (!URL.canParse(given)) return { ok: false, problem: 'invalid', given }
  const url = new URL(given)
  if (url.username || url.password) return { ok: false, problem: 'invalid', given }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return { ok: false, problem: 'invalid', given }
  }
  const hostname = url.hostname.toLowerCase()
  if (isRefused(hostname)) return { ok: false, problem: 'refused', given }
  if (url.protocol === 'http:' && !isLoopback(hostname)) {
    return { ok: false, problem: 'insecure', given }
  }
  url.hash = ''
  return { ok: true, url: url.href, origin: url.origin }
}
