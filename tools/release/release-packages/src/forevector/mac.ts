#!/usr/bin/env bun
/**
 * Builds the macOS app, notarizes it, signs its updater archive, and publishes it as a
 * GitHub release whose `latest.json` installed apps update from (README.md, Forevector releases).
 *
 *   bun run release:mac              build and verify into <target>/forevector-release/<version>
 *   bun run release:mac --publish    then publish it as release v<version>
 *
 * --universal builds one app for Apple silicon and Intel; --skip-notarize and --allow-dirty are for
 * trying the build, and a published release takes neither.
 *
 * The app carries its MCP server, compiled for its architectures after the packages build
 * (`mcp-server.ts`), so it starts one with nothing installed.
 */
import { createHash } from 'node:crypto'
import { createReadStream, existsSync } from 'node:fs'
import { access, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { parseArgs } from 'node:util'

import { minisignPublicKey, verifyMinisign } from '#release/native/minisign'
import { assertSignedVersion } from '#release/native/signature'
import { readReleaseNotes } from '#release/release-notes/read'
import { releaseVersionSchema } from '#release/version'
import { decode } from 'js-base64'
import * as v from 'valibot'

import {
  CommandError,
  remapPathFlags,
  resolveWorkspaceRoot,
  runCommand,
  withRustflags,
  type CommandRequest
} from '@onnich/package-artifacts-tools'

import {
  cargoVersion,
  developerIdentity,
  expandHome,
  feedURL,
  macAssets,
  macDownloads,
  notarySubmissionSchema,
  passwordPath,
  releaseConfigSchema,
  releaseTag,
  updaterFeed,
  type MacTarget
} from './feed.ts'
import { NOTICES_FILE } from './mcp-notices.ts'
import {
  MCP_SERVER_NAME,
  mcpServerBuildCommand,
  mcpServerBundleConfig,
  serverArchitectures
} from './mcp-server.ts'

const { values: options } = parseArgs({
  options: {
    publish: { type: 'boolean', default: false },
    universal: { type: 'boolean', default: false },
    'skip-notarize': { type: 'boolean', default: false },
    'allow-dirty': { type: 'boolean', default: false }
  }
})
if (options.publish && (options['skip-notarize'] || options['allow-dirty'])) {
  throw new Error('A published release is notarized and built from a committed tree')
}

const NOTARY_TIMEOUT_MS = 60 * 60_000
/**
 * The frontend as `bun run build` makes it, without its lint pass: lint is CI's check on changes,
 * not a step of making the app, and a release must not wait on it. The MCP server the app carries
 * builds after the packages it bundles, and before Cargo copies it in (`mcp-server.ts`).
 */
function frontendBuild(mcpServer: string): string {
  return [
    'bun run generate:icons --target desktop',
    'bun run generate:tauri-menu',
    'bun run build:packages',
    mcpServer,
    'bunx vite build'
  ].join(' && ')
}
const BUILD_TIMEOUT_MS = 90 * 60_000
const UPLOAD_TIMEOUT_MS = 30 * 60_000

const root = await resolveWorkspaceRoot(import.meta.dirname)

/** Variables that would make Tauri sign the updater archive or notarize on its own. */
const UNSET = new Set([
  'TAURI_SIGNING_PRIVATE_KEY',
  'TAURI_SIGNING_PRIVATE_KEY_PATH',
  'TAURI_SIGNING_PRIVATE_KEY_PASSWORD',
  'APPLE_ID',
  'APPLE_PASSWORD',
  'APPLE_API_KEY',
  'APPLE_API_ISSUER',
  'APPLE_API_KEY_PATH'
])

/** The environment commands run in: this one without `UNSET`, plus `extra`. */
function environment(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const kept = Object.entries(process.env).filter(([name]) => !UNSET.has(name))
  return {
    ...Object.fromEntries(kept),
    // Bundling calls xattr, hdiutil and SetFile by name: the system's, never a Python install's.
    PATH: `/usr/bin:/bin:/usr/sbin:/sbin:${process.env.PATH ?? ''}`,
    ...extra
  }
}

function run(command: string, args: string[], request: Partial<CommandRequest> = {}) {
  return runCommand({ command, args, cwd: root, env: environment(), ...request })
}

/** The output of a command that may fail, such as notarytool reporting a rejected submission. */
async function output(command: string, args: string[], request: Partial<CommandRequest> = {}) {
  try {
    return (await run(command, args, request)).stdout
  } catch (error) {
    if (error instanceof CommandError && error.stdout.trim()) return error.stdout
    throw error
  }
}

async function succeeds(command: string, args: string[]): Promise<boolean> {
  try {
    await run(command, args)
    return true
  } catch {
    return false
  }
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

async function sha256(path: string): Promise<string> {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return hash.digest('hex')
}

function step(text: string) {
  console.log(`\n▸ ${text}`)
}

async function readJSON(path: string): Promise<unknown> {
  return JSON.parse(await readFile(join(root, path), 'utf8'))
}

// What this release is ---------------------------------------------------------------------------

const config = v.parse(releaseConfigSchema, await readJSON('desktop/forevector-release.json'))
const { productName, version } = v.parse(
  v.object({ productName: v.string(), version: releaseVersionSchema }),
  await readJSON('desktop/tauri.conf.json')
)
const manifest = v.parse(v.object({ version: v.string() }), await readJSON('package.json'))
const crate = cargoVersion(await readFile(join(root, 'desktop/Cargo.toml'), 'utf8'))
if (manifest.version !== version || crate !== version) {
  throw new Error(
    `Versions differ: tauri.conf.json ${version}, package.json ${manifest.version}, Cargo.toml ${crate}`
  )
}
const notes = await readReleaseNotes(join(root, 'CHANGELOG.md'), version)
const tag = releaseTag(version)
const target: MacTarget = options.universal ? 'universal-apple-darwin' : 'aarch64-apple-darwin'
const assets = macAssets(productName, version, target)
const feed = feedURL(config.repository)

const commit = (await run('git', ['rev-parse', 'HEAD'])).stdout.trim()
const changes = (await run('git', ['status', '--porcelain', '--untracked-files=no'])).stdout.trim()
if (changes && !options['allow-dirty']) {
  throw new Error(`Commit or stash these changes first, so the release is one commit:\n${changes}`)
}

// What it is signed with -------------------------------------------------------------------------

const publicKeyText = (await readFile(join(root, 'desktop/updater.key.pub'), 'utf8')).trim()
const publicKey = minisignPublicKey(decode(publicKeyText))
const keyPath = expandHome(config.updaterKey, homedir())
if (!(await exists(keyPath))) {
  throw new Error(
    `No updater key at ${keyPath}. A release is signed with the key whose public half is desktop/updater.key.pub; restore it from your backup.`
  )
}
const keyPassword =
  process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD ??
  (await readFile(passwordPath(keyPath), 'utf8')).trim()
const identity =
  process.env.APPLE_SIGNING_IDENTITY ||
  developerIdentity((await run('security', ['find-identity', '-v', '-p', 'codesigning'])).stdout)

/** Signs a file with the updater key, bound to this version, and checks it as the updater will. */
async function signForUpdater(path: string): Promise<string> {
  await run(
    'bun',
    ['tauri', 'signer', 'sign', '--private-key-path', keyPath, '--app-version', version, path],
    { env: environment({ TAURI_SIGNING_PRIVATE_KEY_PASSWORD: keyPassword }) }
  )
  const signature = (await readFile(`${path}.sig`, 'utf8')).trim()
  assertSignedVersion(
    await verifyMinisign(path, publicKey, decode(signature)),
    version,
    basename(path)
  )
  return signature
}

const scratch = await mkdtemp(join(tmpdir(), 'forevector-release-'))

step('Checking keys, certificates and GitHub before building')
// A wrong or missing key fails here, not after a build and two notarizations.
const probe = join(scratch, 'probe')
await writeFile(probe, version)
await signForUpdater(probe)
console.log(`Updater key matches desktop/updater.key.pub; signing as ${identity}`)

if (!options['skip-notarize']) {
  const profile = ['notarytool', 'history', '--keychain-profile', config.notaryProfile]
  if (!(await succeeds('xcrun', profile))) {
    throw new Error(
      `No notarization credentials. Store them once: xcrun notarytool store-credentials ${config.notaryProfile}`
    )
  }
}
if (options.publish) {
  await run('gh', ['auth', 'status'])
  // The tag names the code the release was built from, so GitHub must have it already.
  if (!(await succeeds('gh', ['api', `repos/${config.repository}/commits/${commit}`]))) {
    throw new Error(`Push ${commit} to ${config.repository} first`)
  }
  if (await succeeds('gh', ['release', 'view', tag, '--repo', config.repository])) {
    throw new Error(
      `${config.repository} already has release ${tag}; a failed run leaves a draft to delete`
    )
  }
}

// Build ------------------------------------------------------------------------------------------

const targetDir = process.env.CARGO_TARGET_DIR ?? join(root, 'target')
const mcpServerDir = join(targetDir, 'onnich-mcp', target)
const bundleDir = join(targetDir, target, 'release', 'bundle')
const app = join(bundleDir, 'macos', `${productName}.app`)
const out = join(targetDir, 'forevector-release', version)
await rm(bundleDir, { recursive: true, force: true })
await rm(out, { recursive: true, force: true })
await mkdir(out, { recursive: true })

step(`Building ${productName} ${version} (${target}) from ${commit.slice(0, 12)}`)
await run(
  'bun',
  [
    'tauri',
    'build',
    '--target',
    target,
    '--bundles',
    'app,dmg',
    '--config',
    JSON.stringify({
      build: { beforeBuildCommand: frontendBuild(mcpServerBuildCommand(target, mcpServerDir)) },
      ...mcpServerBundleConfig(mcpServerDir)
    })
  ],
  {
    output: 'inherit',
    timeoutMs: BUILD_TIMEOUT_MS,
    env: environment({
      APPLE_SIGNING_IDENTITY: identity,
      FOREVECTOR_UPDATER_FEED: feed,
      FOREVECTOR_UPDATER_PUBKEY: publicKeyText,
      VITE_FOREVECTOR_TEAM_SERVER_URL: config.teamServer,
      // The app names its Rust sources without this Mac's folders, as the wasm modules do.
      ...withRustflags(remapPathFlags({ root, targetDir }))
    })
  }
)
await run('codesign', ['--verify', '--deep', '--strict', app])
// A build without its feed would never update again, whatever later releases fix.
const binary = await readFile(join(app, 'Contents', 'MacOS', productName))
if (!binary.includes(feed)) throw new Error(`${productName}.app was built without ${feed}`)
// The MCP server the app starts, signed as the app is, for every architecture the app runs on,
// with the notices its licenses ask the app to carry (`mcp-notices.ts`).
if (!existsSync(join(app, 'Contents', 'Resources', 'notices', NOTICES_FILE))) {
  throw new Error(`${productName}.app was built without the MCP server's notices`)
}
const mcpServer = join(app, 'Contents', 'MacOS', MCP_SERVER_NAME)
const architectures = (await run('lipo', ['-archs', mcpServer])).stdout.trim().split(/\s+/)
for (const architecture of serverArchitectures(target)) {
  if (!architectures.includes(architecture.startsWith('aarch64') ? 'arm64' : 'x86_64')) {
    throw new Error(`${productName}.app carries no MCP server for ${architecture}`)
  }
}
console.log(
  `MCP server ${(await run(mcpServer, ['--version'])).stdout.trim()} (${architectures.join(', ')})`
)

// Notarize ---------------------------------------------------------------------------------------

/** Submits `path` and staples the ticket to `stapled`: the app a zip carries, or the file itself. */
async function notarize(path: string, stapled = path) {
  if (options['skip-notarize']) return
  console.log(`Notarizing ${basename(path)}; Apple usually answers within minutes`)
  const submission = v.parse(
    notarySubmissionSchema,
    JSON.parse(
      await output(
        'xcrun',
        [
          'notarytool',
          'submit',
          path,
          '--keychain-profile',
          config.notaryProfile,
          '--wait',
          '--output-format',
          'json'
        ],
        { timeoutMs: NOTARY_TIMEOUT_MS }
      )
    )
  )
  if (submission.status !== 'Accepted') {
    const log = await output('xcrun', [
      'notarytool',
      'log',
      submission.id,
      '--keychain-profile',
      config.notaryProfile
    ]).catch(() => '')
    throw new Error(`Notarization of ${basename(path)} ended ${submission.status}\n${log}`)
  }
  await run('xcrun', ['stapler', 'staple', stapled])
  await run('xcrun', ['stapler', 'validate', stapled])
}

/** Gatekeeper's verdict, as a Mac that downloaded the file reaches it. */
async function assess(path: string, args: string[]) {
  if (options['skip-notarize']) return
  const { stderr } = await run('spctl', ['--assess', '-v', ...args, path])
  if (!stderr.includes('Notarized Developer ID')) {
    throw new Error(`Gatekeeper does not accept ${basename(path)}:\n${stderr}`)
  }
}

step('Notarizing the app')
// The app is stapled before it is packed, so the DMG and the update both carry its ticket.
const zip = join(scratch, `${productName}.zip`)
await run('ditto', ['-c', '-k', '--keepParent', app, zip])
await notarize(zip, app)
await assess(app, ['--type', 'execute'])

step('Packing and signing the update')
const archive = join(out, assets.archive)
// The updater unpacks `<name>.app/...`; no AppleDouble files or extended attributes.
await run(
  'tar',
  [
    '--no-mac-metadata',
    '--no-xattrs',
    '-czf',
    archive,
    '-C',
    join(bundleDir, 'macos'),
    basename(app)
  ],
  { env: environment({ COPYFILE_DISABLE: '1' }) }
)
const signature = await signForUpdater(archive)

step('Making the disk image')
// Tauri's own DMG holds the app from before stapling; this one, laid out as Tauri lays it out,
// holds the stapled app.
const dmgTools = join(bundleDir, 'dmg')
const stage = join(scratch, 'dmg')
await mkdir(stage)
await run('ditto', [app, join(stage, basename(app))])
const dmg = join(out, assets.dmg)
await run(
  'bash',
  [
    join(dmgTools, 'bundle_dmg.sh'),
    '--volname',
    productName,
    '--volicon',
    join(dmgTools, 'icon.icns'),
    '--icon',
    basename(app),
    '180',
    '170',
    '--app-drop-link',
    '480',
    '170',
    '--window-size',
    '660',
    '400',
    '--hide-extension',
    basename(app),
    dmg,
    stage
  ],
  { cwd: dmgTools, output: 'inherit' }
)
await run('codesign', ['--force', '--sign', identity, '--timestamp', dmg])
step('Notarizing the disk image')
await notarize(dmg)
await assess(dmg, ['--type', 'open', '--context', 'context:primary-signature'])

// Feed -------------------------------------------------------------------------------------------

const latest = join(out, 'latest.json')
await writeFile(
  latest,
  `${JSON.stringify(
    updaterFeed({
      repository: config.repository,
      version,
      notes,
      target,
      archive: assets.archive,
      signature,
      date: new Date()
    }),
    null,
    2
  )}\n`
)
// Fixed-name copies of the disk image for download links (`macDownloads`).
const downloads = macDownloads(productName, target).map((name) => join(out, name))
for (const path of downloads) await copyFile(dmg, path)
const files = [dmg, archive, `${archive}.sig`, latest, ...downloads]
const sums = join(out, 'SHA256SUMS')
const lines = await Promise.all(
  files.map(async (path) => `${await sha256(path)}  ${basename(path)}`)
)
await writeFile(sums, `${lines.join('\n')}\n`)
const notesFile = join(scratch, 'notes.md')
await writeFile(notesFile, `${notes}\n`)
await rm(probe, { force: true })

if (!options.publish) {
  console.log(`\n${productName} ${version} is ready in ${out}`)
  console.log('Publish it with: bun run release:mac --publish')
  process.exit(0)
}

// Publish ----------------------------------------------------------------------------------------

step(`Publishing ${tag} to ${config.repository}`)
// A draft first: the feed must never name an archive that is still uploading.
await run(
  'gh',
  [
    'release',
    'create',
    tag,
    '--repo',
    config.repository,
    '--target',
    commit,
    '--title',
    `${productName} ${version}`,
    '--notes-file',
    notesFile,
    '--draft',
    ...files,
    sums
  ],
  { output: 'inherit', timeoutMs: UPLOAD_TIMEOUT_MS }
)
// Neither draft nor pre-release: installed apps follow GitHub's latest release (feed.ts).
await run(
  'gh',
  [
    'release',
    'edit',
    tag,
    '--repo',
    config.repository,
    '--draft=false',
    '--prerelease=false',
    '--latest'
  ],
  { output: 'inherit' }
)

step('Checking the feed as installed apps read it')
const response = await fetch(feed, { redirect: 'follow' })
const published = v.parse(v.object({ version: v.string() }), await response.json())
if (published.version !== version) {
  throw new Error(`${feed} still offers ${published.version}; is another release marked latest?`)
}
await rm(scratch, { recursive: true, force: true })
console.log(`\nReleased ${productName} ${version}. Installed apps offer it at their next check.`)
for (const path of downloads) {
  console.log(
    `Download: https://github.com/${config.repository}/releases/latest/download/${basename(path)}`
  )
}
