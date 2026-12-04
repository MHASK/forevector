/**
 * How long a query serving a request may run before PostgreSQL cancels it. Rate limits and
 * sessions live in PostgreSQL, so one stuck query would otherwise hold its connection, and every
 * request waiting for one, indefinitely.
 */
export const POSTGRES_STATEMENT_TIMEOUT_MS = 30_000

/**
 * How long opening a connection may take before it fails. Without it `pg` waits forever, so a
 * database the network silently drops packets to stalls startup with nothing logged.
 */
export const POSTGRES_CONNECTION_TIMEOUT_MS = 10_000

/**
 * Forevector: how long an idle connection stays open before the pool closes it. Opening one is the
 * step a busy event loop can fail (its timer fires before the handshake's replies are read), so
 * connections a request reuses outlast the gaps between requests and the email worker's polls.
 */
export const POSTGRES_IDLE_TIMEOUT_MS = 60_000

/** Forevector: when TCP starts probing an idle connection, so one a network dropped is noticed. */
export const POSTGRES_KEEPALIVE_DELAY_MS = 30_000
