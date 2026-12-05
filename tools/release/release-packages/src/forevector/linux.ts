#!/usr/bin/env bun
/**
 * Onnich for x86-64 Linux, as a .deb and an AppImage, added to the GitHub release
 * `release:mac` publishes, so one `latest.json` serves both (README.md, Forevector releases).
 *
 *   bun run release:linux build --out <dir>   on x86-64 Linux: builds both bundles into <dir>
 *   bun run release:linux verify --dir <dir>  checks their .sig files as the updater will
 *   bun run release:linux feed --dir <dir>    writes <dir>/latest.json: the macOS feed plus Linux
 *   bun run release:linux publish --dir <dir> adds them to release v<version> and its feed
 *
 * A Mac cannot build the Linux app, so `build` runs in the Linux build container, from a clean
 * copy of the tree. The bundles are signed with the macOS release's updater key (`mac.ts`) in a
 * separate run that has the key and its password mounted read-only and no network, and `verify`
 * then checks every signature against desktop/updater.key.pub on the Mac.
 */
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import {
  access,
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { parseArgs } from 'node:util'

import { minisignPublicKey, verifyMinisign } from '#release/native/minisign'
import { assertSignedVersion } from '#release/native/signature'
import { releaseVersionSchema } from '#release/version'
import { compact } from 'es-toolkit/array'
import { decode } from 'js-base64'
import * as v from 'valibot'

import {
  remapPathFlags,
  resolveWorkspaceRoot,
  runCommand,
  withRustflags,
  type CommandRequest
} from '@onnich/package-artifacts-tools'
import { sleep } from '@onnich/std/timing'

import { cargoVersion, feedURL, releaseConfigSchema, releaseTag, type UpdaterFeed } from './feed.ts'
import {
  LINUX_TARGET,
  linuxAssets,
  linuxDownloads,
  linuxPlatforms,
  withLinux,
  withSums
} from './linux-feed.ts'
import {
  MCP_SERVER_NAME,
  mcpServerBuildCommand,
  mcpServerBundleConfig,
  type ServerTarget
} from './mcp-server.ts'

const { positionals, values: options } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string' },
    dir: { type: 'string' },
    mac: { type: 'string' }
  }
})
const [command] = positionals

/** How many times, `FEED_RETRY_MS` apart, the published feed is read again before giving up. */
const FEED_ATTEMPTS = 20
/** How long to wait before reading the published feed again: a new release takes a while to show. */
const FEED_RETRY_MS = 30_000
const BUILD_TIMEOUT_MS = 180 * 60_000
const UPLOAD_TIMEOUT_MS = 30 * 60_000

const root = await resolveWorkspaceRoot(import.meta.dirname)

/** Variables that would make Tauri sign or notarize on its own; signing is a step of its own. */
const UNSET = new Set([
  'TAURI_SIGNING_PRIVATE_KEY',
  'TAURI_SIGNING_PRIVATE_KEY_PATH',
  'TAURI_SIGNING_PRIVATE_KEY_PASSWORD'
])

function environment(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const kept = Object.entries(process.env).filter(([name]) => !UNSET.has(name))
  return { ...Object.fromEntries(kept), ...extra }
}

function run(name: string, args: string[], request: Partial<CommandRequest> = {}) {
  return runCommand({ command: name, args, cwd: root, env: environment(), ...request })
}

async function succeeds(name: string, args: string[]): Promise<boolean> {
  try {
    await run(name, args)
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

/** The frontend as `mac.ts` builds it for a release: no lint pass, the MCP server before Vite. */
function frontendBuild(mcpServer: string): string {
  return [
    'bun run generate:icons --target desktop',
    'bun run generate:tauri-menu',
    'bun run build:packages',
    mcpServer,
    'bunx vite build'
  ].join(' && ')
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
const assets = linuxAssets(productName, version)
const feed = feedURL(config.repository)
const tag = releaseTag(version)
const publicKeyText = (await readFile(join(root, 'desktop/updater.key.pub'), 'utf8')).trim()

function folder(option: string | undefined, name: string): string {
  if (!option) throw new Error(`${command} takes --${name} <folder>`)
  return option
}

// build ------------------------------------------------------------------------------------------

async function build(out: string) {
  if (process.platform !== 'linux' || process.arch !== 'x64') {
    throw new Error('The Linux app builds on x86-64 Linux: run SP/release/linux/build.sh')
  }
  const targetDir = process.env.CARGO_TARGET_DIR ?? join(root, 'target')
  // A string, so the target type-checks before and after mcp-server.ts learns Linux.
  const target: string = LINUX_TARGET
  const mcpServerDir = join(targetDir, 'onnich-mcp', target)
  const bundleDir = join(targetDir, target, 'release', 'bundle')
  await rm(bundleDir, { recursive: true, force: true })
  // The bundler writes each bundle's type (deb, AppImage) into this binary in place, which the
  // updater reads to pick its installer; Cargo keeps a binary it built, so it is linked afresh.
  await rm(join(targetDir, target, 'release', productName), { force: true })
  await mkdir(out, { recursive: true })

  step(`Building ${productName} ${version} (${target})`)
  await run(
    'bun',
    [
      'tauri',
      'build',
      '--target',
      target,
      '--bundles',
      'deb,appimage',
      '--config',
      JSON.stringify({
        build: {
          beforeBuildCommand: frontendBuild(
            mcpServerBuildCommand(target as ServerTarget, mcpServerDir)
          )
        },
        ...mcpServerBundleConfig(mcpServerDir)
      })
    ],
    {
      output: 'inherit',
      timeoutMs: BUILD_TIMEOUT_MS,
      env: environment({
        FOREVECTOR_UPDATER_FEED: feed,
        FOREVECTOR_UPDATER_PUBKEY: publicKeyText,
        VITE_FOREVECTOR_TEAM_SERVER_URL: config.teamServer,
        // The app names its Rust sources without this machine's folders, as the wasm modules do.
        ...withRustflags(remapPathFlags({ root, targetDir }))
      })
    }
  )

  step('Checking the bundles')
  // A build without its feed would never update again, whatever later releases fix.
  const binary = await readFile(join(targetDir, target, 'release', productName))
  if (!binary.includes(feed)) throw new Error(`${productName} was built without ${feed}`)
  const deb = join(bundleDir, 'deb', assets.deb)
  const appImage = join(bundleDir, 'appimage', assets.appImage)
  for (const path of [deb, appImage]) {
    if (!(await exists(path))) {
      const made = await readdir(join(path, '..')).catch(() => [])
      throw new Error(`No ${basename(path)}; the bundler made: ${made.join(', ') || 'nothing'}`)
    }
  }
  // The package's files as tar names them (`usr/bin/…`, or `./usr/bin/…` from other dpkg-debs).
  const listed = (await run('dpkg-deb', ['-c', deb])).stdout
    .split('\n')
    .map((line) => line.trim().split(/\s+/).at(-1) ?? '')
  const members = compact(listed)
  const member = (path: string) => members.find((name) => name.replace(/^\.\//, '') === path)
  const extract = async (name: string) =>
    (await run('sh', ['-c', 'dpkg-deb --fsys-tarfile "$0" | tar -xO "$1"', deb, name])).stdout
  if (!member(`usr/bin/${MCP_SERVER_NAME}`)) {
    throw new Error(`${assets.deb} carries no ${MCP_SERVER_NAME}`)
  }
  // The .deb's app updates as a .deb (pkexec dpkg -i) only if it knows it was installed from one.
  const app = member(`usr/bin/${productName}`)
  if (!app) throw new Error(`${assets.deb} carries no ${productName}`)
  const marker = (
    await run('sh', [
      '-c',
      `dpkg-deb --fsys-tarfile "$0" | tar -xO "$1" | grep -a -o -m1 '__TAURI_BUNDLE_TYPE_VAR_[A-Z]*'`,
      deb,
      app
    ])
  ).stdout.trim()
  if (marker !== '__TAURI_BUNDLE_TYPE_VAR_DEB') {
    throw new Error(`${assets.deb}'s ${productName} is marked ${marker || 'nothing'}`)
  }
  const desktopEntry = members.find((name) =>
    /^(\.\/)?usr\/share\/applications\/[^/]+\.desktop$/.test(name)
  )
  if (!desktopEntry) throw new Error(`${assets.deb} has no desktop entry`)
  const entry = await extract(desktopEntry)
  // Invitations and shared files open in the app through onnich:// links, and through the links
  // the release before the rename wrote.
  for (const scheme of ['onnich', 'tomadora']) {
    if (!new RegExp(`^MimeType=.*x-scheme-handler/${scheme}(;|$)`, 'm').test(entry)) {
      throw new Error(`${desktopEntry} does not register ${scheme}:// links:\n${entry}`)
    }
  }
  console.log(`${desktopEntry}:\n${entry.trim()}`)

  await copyFile(deb, join(out, assets.deb))
  await copyFile(appImage, join(out, assets.appImage))
  const info = {
    productName,
    version,
    target,
    feed,
    commit: process.env.RELEASE_COMMIT ?? null,
    files: await Promise.all(
      [assets.deb, assets.appImage].map(async (name) => ({
        name,
        sha256: await sha256(join(out, name))
      }))
    )
  }
  await writeFile(join(out, 'build-info.json'), `${JSON.stringify(info, null, 2)}\n`)
  console.log(`\n${productName} ${version} for Linux is in ${out}; sign it next (build.sh sign)`)
}

// verify -----------------------------------------------------------------------------------------

/** Each bundle's signature, checked against desktop/updater.key.pub and bound to this version. */
async function verify(dir: string): Promise<{ deb: string; appImage: string }> {
  const publicKey = minisignPublicKey(decode(publicKeyText))
  async function signatureOf(name: string): Promise<string> {
    const path = join(dir, name)
    const signature = (await readFile(`${path}.sig`, 'utf8')).trim()
    assertSignedVersion(await verifyMinisign(path, publicKey, decode(signature)), version, name)
    console.log(`${name}: signed for ${version} with desktop/updater.key.pub`)
    return signature
  }
  return { deb: await signatureOf(assets.deb), appImage: await signatureOf(assets.appImage) }
}

// feed -------------------------------------------------------------------------------------------

const feedSchema = v.object({
  version: v.string(),
  notes: v.string(),
  pub_date: v.string(),
  platforms: v.record(v.string(), v.object({ signature: v.string(), url: v.string() }))
})

async function writeFeed(dir: string, macFeed: string): Promise<UpdaterFeed> {
  const signatures = await verify(dir)
  const mac = v.parse(feedSchema, JSON.parse(await readFile(macFeed, 'utf8')))
  const merged = withLinux(
    mac,
    version,
    linuxPlatforms(config.repository, version, assets, signatures)
  )
  await writeFile(join(dir, 'latest.json'), `${JSON.stringify(merged, null, 2)}\n`)
  console.log(`${join(dir, 'latest.json')}: ${Object.keys(merged.platforms).join(', ')}`)
  return merged
}

// publish ----------------------------------------------------------------------------------------

async function publish(dir: string) {
  await run('gh', ['auth', 'status'])
  // `release:mac --publish` makes the release; this adds Linux to it.
  if (!(await succeeds('gh', ['release', 'view', tag, '--repo', config.repository]))) {
    throw new Error(`${config.repository} has no release ${tag}; run release:mac --publish first`)
  }
  const scratch = await mkdtemp(join(tmpdir(), 'forevector-linux-release-'))
  await run('gh', [
    'release',
    'download',
    tag,
    '--repo',
    config.repository,
    '--pattern',
    'latest.json',
    '--pattern',
    'SHA256SUMS',
    '--dir',
    scratch
  ])
  const merged = await writeFeed(dir, join(scratch, 'latest.json'))
  // Fixed-name copies for download links (`linuxDownloads`), uploaded with the bundles.
  const downloads = linuxDownloads(productName)
  await copyFile(join(dir, assets.deb), join(dir, downloads.deb))
  await copyFile(join(dir, assets.appImage), join(dir, downloads.appImage))
  const files = [
    assets.deb,
    assets.appImage,
    `${assets.deb}.sig`,
    `${assets.appImage}.sig`,
    downloads.deb,
    downloads.appImage
  ]
  const lines = await Promise.all(
    [...files, 'latest.json'].map(async (name) => `${await sha256(join(dir, name))}  ${name}`)
  )
  const sums = join(dir, 'SHA256SUMS')
  await writeFile(sums, withSums(await readFile(join(scratch, 'SHA256SUMS'), 'utf8'), lines))

  step(`Adding Linux to ${tag}`)
  // The bundles first: the feed must never name a file that is not there yet.
  await run(
    'gh',
    [
      'release',
      'upload',
      tag,
      '--repo',
      config.repository,
      '--clobber',
      ...files.map((name) => join(dir, name))
    ],
    { output: 'inherit', timeoutMs: UPLOAD_TIMEOUT_MS }
  )
  await run(
    'gh',
    [
      'release',
      'upload',
      tag,
      '--repo',
      config.repository,
      '--clobber',
      join(dir, 'latest.json'),
      sums
    ],
    { output: 'inherit' }
  )

  step('Checking the feed as installed apps read it')
  // GitHub's download CDN serves the previous latest.json for a few minutes after an upload.
  const missing = async () => {
    const response = await fetch(feed, { redirect: 'follow', cache: 'no-store' })
    const published = v.parse(feedSchema, await response.json())
    return Object.keys(merged.platforms).filter(
      (platform) => published.version !== version || !published.platforms[platform]
    )
  }
  let absent = await missing()
  for (let attempt = 1; absent.length > 0 && attempt <= FEED_ATTEMPTS; attempt++) {
    console.log(`The feed does not offer ${absent.join(', ')} yet; checking again in 30 s`)
    await sleep(FEED_RETRY_MS)
    absent = await missing()
  }
  if (absent.length > 0) {
    throw new Error(`${feed} does not offer ${version} for ${absent.join(', ')} yet`)
  }
  await rm(scratch, { recursive: true, force: true })
  console.log(`\nAdded Linux to ${productName} ${version}.`)
  for (const name of [downloads.deb, downloads.appImage]) {
    console.log(
      `Download: https://github.com/${config.repository}/releases/latest/download/${name}`
    )
  }
}

switch (command) {
  case 'build':
    await build(folder(options.out, 'out'))
    break
  case 'verify':
    await verify(folder(options.dir, 'dir'))
    break
  case 'feed':
    await writeFeed(
      folder(options.dir, 'dir'),
      options.mac ??
        join(
          process.env.CARGO_TARGET_DIR ?? join(root, 'target'),
          'forevector-release',
          version,
          'latest.json'
        )
    )
    break
  case 'publish':
    await publish(folder(options.dir, 'dir'))
    break
  default:
    throw new Error(
      'Usage: release:linux <build --out|verify --dir|feed --dir [--mac]|publish --dir>'
    )
}
