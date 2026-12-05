import { environmentNames } from '#cloud/server/config/environment'

import { cloudflareRayId } from './logging'

/**
 * The Worker variable that takes a deployment off the air: every request answers 503 and scheduled
 * cleanup does nothing, while the deploy that sets it restarts the rooms' objects and closes their
 * sockets, so a database restore can run under it. Its older names still take a deployment off
 * the air until beta.7 (`environmentNames`).
 */
export const MAINTENANCE_VARIABLE = 'ONNICH_CLOUD_MAINTENANCE'

export function inMaintenance(env: Record<string, unknown>): boolean {
  return environmentNames(MAINTENANCE_VARIABLE).some((name) => env[name] === 'on')
}

/** How a relay socket open when maintenance began is closed: the service restarts. */
export const MAINTENANCE_CLOSE_CODE = 1012

/**
 * What every request gets meanwhile; clients retry, and nothing reaches the database. It names the
 * request as other responses do, by its ray ID.
 */
export function maintenanceResponse(request: Request): Response {
  // The server product's name.
  return new Response('Onnich Cloud is down for maintenance.', {
    status: 503,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Retry-After': '300',
      'X-Request-Id': cloudflareRayId(request.headers) ?? crypto.randomUUID()
    }
  })
}
