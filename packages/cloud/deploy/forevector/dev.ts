/**
 * Forevector: a local team server for development, beside the editor's own development server on
 * http://localhost:1420. `up` starts compose.dev.yml's services, writes the server's settings, and
 * runs the server from source with its sign-in pages served by a second Vite server; `down` stops
 * the services and keeps their data (`down --volumes` deletes it).
 *
 * The editor reaches it as a self-hosted server at http://localhost:8787 (Home, Connect a
 * server). Secrets are made once and kept in packages/cloud/deploy/generated/, which git ignores.
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { stringify } from 'smol-toml'
import * as v from 'valibot'

import { randomHex } from '@open-pencil/std/random'

const deployDirectory = resolve(dirname(fileURLToPath(import.meta.url)))
const root = resolve(deployDirectory, '../../../..')
const composeFile = join(deployDirectory, 'compose.dev.yml')
const generatedDirectory = join(root, 'packages/cloud/deploy/generated')
const secretsFile = join(generatedDirectory, 'forevector-dev.secrets.json')
const configFile = join(generatedDirectory, 'forevector-dev.toml')

const PORTS = {
  server: Number(process.env.FOREVECTOR_DEV_PORT ?? 8787),
  site: Number(process.env.FOREVECTOR_DEV_SITE_PORT ?? 1430),
  postgres: Number(process.env.FOREVECTOR_DEV_POSTGRES_PORT ?? 54330),
  storage: Number(process.env.FOREVECTOR_DEV_STORAGE_PORT ?? 3900),
  smtp: Number(process.env.FOREVECTOR_DEV_SMTP_PORT ?? 1025),
  turn: Number(process.env.FOREVECTOR_DEV_TURN_PORT ?? 3478)
}
const PUBLIC_URL = `http://localhost:${PORTS.server}`
/** The editor's development server, which signs in to this server as a self-hosted one. */
const EDITOR_ORIGINS = ['http://localhost:1420', 'http://127.0.0.1:1420']

const devSecretsSchema = v.object({
  POSTGRES_PASSWORD: v.string(),
  BETTER_AUTH_SECRET: v.string(),
  S3_ACCESS_KEY_ID: v.string(),
  S3_SECRET_ACCESS_KEY: v.string(),
  GARAGE_RPC_SECRET: v.string(),
  GARAGE_ADMIN_TOKEN: v.string(),
  TURN_SECRET: v.string()
})
type DevSecrets = v.InferOutput<typeof devSecretsSchema>

/**
 * The Google OAuth client the server signs people in with, when one is given: from the
 * environment, or from `generated/forevector-dev.google.json` (`{ "GOOGLE_CLIENT_ID": "…",
 * "GOOGLE_CLIENT_SECRET": "…" }`, gitignored). Without both, the sign-in page offers no Google.
 */
const googleFile = join(generatedDirectory, 'forevector-dev.google.json')
const googleSchema = v.object({ GOOGLE_CLIENT_ID: v.string(), GOOGLE_CLIENT_SECRET: v.string() })
type GoogleClient = v.InferOutput<typeof googleSchema>

async function googleClient(): Promise<GoogleClient | null> {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env
  if (GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET) return { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET }
  if (!existsSync(googleFile)) return null
  const kept = v.safeParse(
    v.pipe(v.string(), v.parseJson(), googleSchema),
    await readFile(googleFile, 'utf8')
  )
  if (!kept.success)
    throw new Error(`${googleFile} needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET`)
  return kept.output.GOOGLE_CLIENT_ID && kept.output.GOOGLE_CLIENT_SECRET ? kept.output : null
}

/** Secrets made once, so a restart keeps the database, the bucket, and signed-in sessions. */
async function devSecrets(): Promise<DevSecrets> {
  await mkdir(generatedDirectory, { recursive: true })
  if (existsSync(secretsFile)) {
    const kept = v.safeParse(
      v.pipe(v.string(), v.parseJson(), devSecretsSchema),
      await readFile(secretsFile, 'utf8')
    )
    if (kept.success) return kept.output
  }
  const secrets: DevSecrets = {
    POSTGRES_PASSWORD: randomHex(24),
    BETTER_AUTH_SECRET: randomHex(32),
    // Garage takes key IDs of its own form: GK and 24 hexadecimal digits.
    S3_ACCESS_KEY_ID: `GK${randomHex(12)}`,
    S3_SECRET_ACCESS_KEY: randomHex(32),
    GARAGE_RPC_SECRET: randomHex(32),
    GARAGE_ADMIN_TOKEN: randomHex(32),
    TURN_SECRET: randomHex(32)
  }
  await writeFile(secretsFile, `${JSON.stringify(secrets, null, 2)}\n`, { mode: 0o600 })
  return secrets
}

function deploymentTOML(google: GoogleClient | null): string {
  const turnHost = `127.0.0.1:${PORTS.turn}`
  return `${stringify({
    schema_version: 2,
    deployment: {
      mode: 'self-hosted',
      public_url: PUBLIC_URL,
      indexing: 'deny',
      trusted_origins: [...EDITOR_ORIGINS, PUBLIC_URL],
      local_editor: true,
      branding: { name: 'Tomadora' }
    },
    database: {},
    authentication: {
      enrollment: { mode: 'open', notification_emails: [] },
      email_password: {
        enabled: true,
        sign_up: true,
        minimum_password_length: 10,
        maximum_password_length: 128,
        verification_link_lifetime_minutes: 60,
        password_reset_link_lifetime_minutes: 60,
        compromised_password_check: false
      },
      mfa: {
        required_for_admins: false,
        totp: true,
        recovery_codes: true,
        trusted_device_lifetime_days: 14
      },
      passkeys: { enabled: true, rp_name: 'Tomadora' },
      trusted_proxies: { headers: [], addresses: [] },
      // The secret is read from GOOGLE_CLIENT_SECRET, which the server gets below.
      providers: google ? { google: { client_id: { from_env: 'GOOGLE_CLIENT_ID' } } } : {}
    },
    object_storage: {
      endpoint: `http://127.0.0.1:${PORTS.storage}`,
      region: 'garage',
      bucket: 'forevector',
      force_path_style: true,
      checksum_verification: 'metadata',
      maximum_upload_bytes: 1_073_741_824
    },
    collaboration: {
      maximum_message_bytes: 1_048_576,
      maximum_connections_per_room: 1000,
      peer_to_peer: {
        signaling: true,
        stun_urls: [`stun:${turnHost}`],
        turn_urls: [`turn:${turnHost}?transport=udp`, `turn:${turnHost}?transport=tcp`],
        credential_lifetime_minutes: 720
      }
    },
    documents: {
      retention_days: 30,
      purge_grace_days: 7,
      // Off unless TEAM_FILE_STORAGE=on: team files live on members' devices.
      team_file_storage: process.env.TEAM_FILE_STORAGE === 'on' ? 'on' : 'off'
    },
    email: {
      transport: 'smtp',
      from: 'Tomadora <forevector@localhost>',
      smtp: { host: '127.0.0.1', port: PORTS.smtp, secure: false }
    },
    workers: {
      email: { batch_size: 50, interval_ms: 1000, lease_ms: 300_000, maximum_attempts: 5 },
      cleanup: { enabled: true, batch_size: 100, interval_ms: 60_000, lease_ms: 300_000 }
    },
    entitlements: {
      source: 'static',
      documents: { maximum_file_bytes: 1_073_741_824, revision_history: true },
      storage: { maximum_bytes: 1_099_511_627_776 },
      sharing: { links: true, guest_view: true, guest_edit: false, guest_presence: true },
      collaboration: { enabled: true, maximum_participants: 100 }
    }
  })}\n`
}

function compose(...args: string[]): string[] {
  return ['docker', 'compose', '--file', composeFile, ...args]
}

async function run(
  command: string[],
  environment: Record<string, string | undefined> = process.env
): Promise<number> {
  const [program = '', ...args] = command
  const child = spawn(program, args, { cwd: root, env: environment, stdio: 'inherit' })
  return new Promise((done, fail) => {
    child.once('error', fail)
    child.once('exit', (code) => done(code ?? 1))
  })
}

/** The origins that upload to the bucket from a browser: the editor's, and the server's pages. */
const STORAGE_ORIGINS = [...EDITOR_ORIGINS, PUBLIC_URL]

/**
 * The bucket's CORS rules: one per origin. Garage answers a preflight with every origin of the
 * rule that matched, joined in one header, which browsers refuse unless it names one origin.
 */
export function storageCORS(origins: readonly string[]): string {
  return JSON.stringify({
    CORSRules: origins.map((origin) => ({
      AllowedOrigins: [origin],
      AllowedMethods: ['GET', 'PUT', 'HEAD'],
      AllowedHeaders: ['*'],
      ExposeHeaders: ['ETag'],
      MaxAgeSeconds: 3600
    }))
  })
}

function composeEnvironment(secrets: DevSecrets): Record<string, string | undefined> {
  return { ...process.env, ...secrets, FOREVECTOR_DEV_CORS: storageCORS(STORAGE_ORIGINS) }
}

/**
 * Sets the bucket's CORS rules, then asks the bucket as each origin's browser would before an
 * upload, and fails unless every answer allows exactly that one origin.
 */
async function applyStorageCORS(secrets: DevSecrets): Promise<void> {
  if ((await run(compose('run', '--rm', 'storage-cors'), composeEnvironment(secrets))) !== 0) {
    throw new Error('Setting the bucket CORS rules failed')
  }
  for (const origin of STORAGE_ORIGINS) {
    const response = await fetch(
      `http://127.0.0.1:${PORTS.storage}/forevector/documents/cors-check.fig`,
      {
        method: 'OPTIONS',
        headers: {
          Origin: origin,
          'Access-Control-Request-Method': 'PUT',
          'Access-Control-Request-Headers': 'content-type'
        }
      }
    )
    const allowed = response.headers.get('access-control-allow-origin')
    if (allowed !== origin) {
      throw new Error(`Storage allows ${JSON.stringify(allowed)} for ${origin}, not just ${origin}`)
    }
  }
  console.warn(`Storage CORS:           one origin each for ${STORAGE_ORIGINS.join(', ')}`)
}

async function up(): Promise<void> {
  const secrets = await devSecrets()
  const services = composeEnvironment(secrets)
  const started = await run(
    compose('up', '--detach', '--wait', 'postgres', 'storage', 'turn', 'mailpit'),
    services
  )
  if (started !== 0) throw new Error('The services did not start')
  await applyStorageCORS(secrets)
  const google = await googleClient()
  await writeFile(configFile, deploymentTOML(google), { mode: 0o600 })

  const siteURL = `http://localhost:${PORTS.site}`
  // The server's sign-in and account pages come from Vite in its `cloud` mode, as in cloud:dev.
  const site = spawn(
    'bunx',
    ['vite', '--mode', 'cloud', '--port', String(PORTS.site), '--strictPort'],
    { cwd: root, env: process.env, stdio: 'inherit' }
  )
  console.warn(`Tomadora team server: ${PUBLIC_URL}`)
  console.warn(`Captured email:         http://127.0.0.1:8025`)
  console.warn(
    google
      ? `Google sign-in:         on, redirect URI ${PUBLIC_URL}/api/auth/callback/google`
      : `Google sign-in:         off (see packages/cloud/deploy/google-sign-in.md)`
  )
  console.warn('Stop the services with `bun packages/cloud/deploy/forevector/dev.ts down`.')
  try {
    process.exitCode = await run(['bun', 'run', '--cwd', 'packages/cloud', 'dev'], {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: String(PORTS.server),
      TOMADORA_CLOUD_CONFIG: configFile,
      TOMADORA_CLOUD_DEV_SITE_URL: siteURL,
      OPENPENCIL_CLOUD_CONFIG: configFile,
      OPENPENCIL_CLOUD_DEV_SITE_URL: siteURL,
      DATABASE_URL: `postgresql://forevector:${secrets.POSTGRES_PASSWORD}@127.0.0.1:${PORTS.postgres}/forevector`,
      BETTER_AUTH_SECRET: secrets.BETTER_AUTH_SECRET,
      S3_ACCESS_KEY_ID: secrets.S3_ACCESS_KEY_ID,
      S3_SECRET_ACCESS_KEY: secrets.S3_SECRET_ACCESS_KEY,
      TURN_SECRET: secrets.TURN_SECRET,
      ...google
    })
  } finally {
    site.kill()
  }
}

async function down(removeVolumes: boolean): Promise<void> {
  const secrets = await devSecrets()
  await run(compose('down', ...(removeVolumes ? ['--volumes'] : [])), composeEnvironment(secrets))
}

const [command = 'up', option] = process.argv.slice(2)
if (command === 'up') await up()
else if (command === 'down') await down(option === '--volumes')
// Sets the bucket's CORS rules again on running services, keeping their data.
else if (command === 'cors') await applyStorageCORS(await devSecrets())
else {
  throw new Error(
    'Usage: bun packages/cloud/deploy/forevector/dev.ts [up | down [--volumes] | cors]'
  )
}
