import { createServer } from 'node:http'

import { getRequestListener } from '@hono/node-server'

/**
 * Forevector: how long an idle keep-alive connection stays open, longer than a proxy in front keeps
 * its own idle connections to the server (Caddy's default is two minutes). Closing first races the
 * proxy reusing the connection, which then answers its request 502, and a busy event loop fires the
 * close late, after the proxy already sent a request on it.
 */
export const KEEP_ALIVE_TIMEOUT_MS = 130_000
/** Forevector: how long a request's headers may take, which Node wants past the keep-alive time. */
export const HEADERS_TIMEOUT_MS = KEEP_ALIVE_TIMEOUT_MS + 5_000

/** Serves a fetch handler over Node HTTP and resolves once the port is bound. */
export async function listen(
  fetch: (request: Request) => Promise<Response>,
  port: number,
  hostname: string
) {
  const listener = getRequestListener(fetch)
  const server = createServer((request, response) => {
    void listener(request, response)
  })
  server.keepAliveTimeout = KEEP_ALIVE_TIMEOUT_MS
  server.headersTimeout = HEADERS_TIMEOUT_MS
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, hostname, () => {
      server.off('error', reject)
      resolve()
    })
  })
  const address = server.address()
  const boundPort = typeof address === 'object' && address ? address.port : port
  return {
    url: new URL(`http://localhost:${boundPort}`),
    http: server,
    close: () =>
      new Promise<void>((done, fail) => {
        server.close((error) => {
          if (error) fail(error)
          else done()
        })
      })
  }
}
