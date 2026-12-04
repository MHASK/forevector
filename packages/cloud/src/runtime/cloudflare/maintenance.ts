import { legacyEnvironmentName } from '#cloud/server/config/environment'

import { cloudflareRayId } from './logging'

/**
 * The Worker variable that takes a deployment off the air, as the Deploy Cloud workflow's
 * `maintenance` input sets it: every request answers 503 and scheduled cleanup does nothing, while
 * the deploy itself restarts the rooms' objects and closes their sockets. A database restore runs
 * under it (deploy/openpencil/README.md). Forevector: renamed, and upstream's
 * `OPENPENCIL_CLOUD_MAINTENANCE` still takes a deployment off the air.
 */
export const MAINTENANCE_VARIABLE = 'TOMADORA_CLOUD_MAINTENANCE'

export function inMaintenance(env: Record<string, unknown>): boolean {
  return [MAINTENANCE_VARIABLE, legacyEnvironmentName(MAINTENANCE_VARIABLE)].some(
    (name) => name !== undefined && env[name] === 'on'
  )
}

/** How a relay socket open when maintenance began is closed: the service restarts. */
export const MAINTENANCE_CLOSE_CODE = 1012

/**
 * What every request gets meanwhile; clients retry, and nothing reaches the database. It names the
 * request as other responses do, by its ray ID.
 */
export function maintenanceResponse(request: Request): Response {
  // Forevector: the server product's name.
  return new Response('Tomadora Cloud is down for maintenance.', {
    status: 503,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Retry-After': '300',
      'X-Request-Id': cloudflareRayId(request.headers) ?? crypto.randomUUID()
    }
  })
}
