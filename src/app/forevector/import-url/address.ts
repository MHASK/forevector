/**
 * Forevector: which web addresses a page may be imported from. Only `http:` and `https:`, and only
 * public ones: an address on this computer (localhost) only when the person typed it, and never one
 * on the local network, which a page or an agent could otherwise reach through the app. An address
 * is judged by what it says. On the desktop the app's host holds the files a public page loads to
 * public addresses too, by where their names lead (`desktop/src/network/address.rs`), and an
 * agent's page itself is fetched the same way (`page.ts`).
 */

export type WebAddressProblem = 'scheme' | 'loopback' | 'private'

/** Names that only a local network answers to. */
const LOCAL_SUFFIXES = ['.local', '.internal', '.intranet', '.lan', '.home', '.home.arpa', '.corp']

function ipv4Parts(host: string): number[] | null {
  const parts = host.split('.')
  if (parts.length !== 4 || !parts.every((part) => /^\d{1,3}$/.test(part))) return null
  const numbers = parts.map(Number)
  return numbers.every((part) => part <= 255) ? numbers : null
}

function ipv4Kind(parts: readonly number[]): 'loopback' | 'private' | 'public' {
  const [a = 0, b = 0] = parts
  if (a === 127) return 'loopback'
  if (
    a === 0 ||
    a === 10 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19))
  ) {
    return 'private'
  }
  return 'public'
}

/** The IPv4 address an IPv6 one maps (`::ffff:7f00:1`), or null. */
function mappedIPv4(host: string): number[] | null {
  const match = /^::ffff:([\da-f]{1,4}):([\da-f]{1,4})$/.exec(host)
  if (!match) return null
  const high = Number.parseInt(match[1], 16)
  const low = Number.parseInt(match[2], 16)
  return [high >> 8, high & 0xff, low >> 8, low & 0xff]
}

function ipv6Kind(host: string): 'loopback' | 'private' | 'public' {
  if (host === '::1') return 'loopback'
  const mapped = mappedIPv4(host)
  if (mapped) return ipv4Kind(mapped)
  if (host === '::' || /^f[cd]/.test(host) || /^fe[89ab]/.test(host) || host.startsWith('ff')) {
    return 'private'
  }
  return 'public'
}

function hostKind(hostname: string): 'loopback' | 'private' | 'public' {
  const host = hostname.toLowerCase().replace(/\.$/, '')
  if (host.startsWith('[') && host.endsWith(']')) return ipv6Kind(host.slice(1, -1))
  const ipv4 = ipv4Parts(host)
  if (ipv4) return ipv4Kind(ipv4)
  if (host === 'localhost' || host.endsWith('.localhost')) return 'loopback'
  // A name of one word is a computer on the local network, as `printer` or `nas`.
  if (!host.includes('.') || LOCAL_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
    return 'private'
  }
  return 'public'
}

/**
 * Why a page may not be imported from `url`, or null when it may. `typed` says the person typed
 * the address, which lets this computer's own addresses through; an agent's never do.
 */
export function webAddressProblem(
  url: URL,
  { typed }: { typed: boolean }
): WebAddressProblem | null {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'scheme'
  const kind = hostKind(url.hostname)
  if (kind === 'loopback') return typed ? null : 'loopback'
  return kind === 'private' ? 'private' : null
}
