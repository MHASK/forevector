import { join } from 'node:path'

import { uniq } from 'es-toolkit'
import * as v from 'valibot'

/**
 * Forevector: who publishes the desktop app and what a release build carries
 * (`desktop/forevector-release.json`). A fork changes this file to release from its own repository.
 */
export const releaseConfigSchema = v.object({
  /** The GitHub repository, `owner/name`, whose latest release installed apps update from. */
  repository: v.pipe(v.string(), v.regex(/^[\w.-]+\/[\w.-]+$/)),
  /** The team server a fresh install offers to connect to; empty for none. */
  teamServer: v.union([v.literal(''), v.pipe(v.string(), v.url(), v.startsWith('https://'))]),
  /** The `xcrun notarytool store-credentials` profile that notarizes the app. */
  notaryProfile: v.pipe(v.string(), v.minLength(1)),
  /** The updater's minisign private key, `~` for the home folder; its password sits beside it. */
  updaterKey: v.pipe(v.string(), v.endsWith('.key'))
})
export type ReleaseConfig = v.InferOutput<typeof releaseConfigSchema>

/** The macOS builds a release can carry: Apple silicon only, or one app for both architectures. */
export const MAC_TARGETS = ['aarch64-apple-darwin', 'universal-apple-darwin'] as const
export type MacTarget = (typeof MAC_TARGETS)[number]

const ARCHITECTURE: Record<MacTarget, string> = {
  'aarch64-apple-darwin': 'aarch64',
  'universal-apple-darwin': 'universal'
}

/** The feed entries a build answers: the updater asks for `darwin-<arch>` of the running Mac. */
const UPDATER_PLATFORMS: Record<MacTarget, string[]> = {
  'aarch64-apple-darwin': ['darwin-aarch64'],
  'universal-apple-darwin': ['darwin-aarch64', 'darwin-x86_64']
}

/**
 * The one feed every build reads: the `latest.json` of the repository's latest release. GitHub's
 * latest release is never a draft or a pre-release, so each release, betas included, is published
 * as neither, and the newest one published is the one installed apps move to.
 */
export function feedURL(repository: string): string {
  return `https://github.com/${repository}/releases/latest/download/latest.json`
}

export function releaseTag(version: string): string {
  return `v${version}`
}

export function assetURL(repository: string, version: string, name: string): string {
  return `https://github.com/${repository}/releases/download/${releaseTag(version)}/${name}`
}

/** The files a macOS release uploads, named as Tauri names its bundles. */
export function macAssets(productName: string, version: string, target: MacTarget) {
  const base = `${productName}_${version}_${ARCHITECTURE[target]}`
  return {
    dmg: `${base}.dmg`,
    archive: `${base}.app.tar.gz`,
    signature: `${base}.app.tar.gz.sig`
  }
}

/**
 * Copies of the disk image under names without the version, so download buttons can link
 * `releases/latest/download/<name>` and always get the newest build. A universal image serves
 * both architectures' links.
 */
export function macDownloads(productName: string, target: MacTarget): string[] {
  return target === 'universal-apple-darwin'
    ? [`${productName}-mac-arm64.dmg`, `${productName}-mac-x64.dmg`]
    : [`${productName}-mac-arm64.dmg`]
}

export interface UpdaterFeed {
  version: string
  notes: string
  pub_date: string
  platforms: Record<string, { signature: string; url: string }>
}

/** The `latest.json` Tauri's updater reads, for the updater archive of one macOS build. */
export function updaterFeed(input: {
  repository: string
  version: string
  notes: string
  target: MacTarget
  archive: string
  signature: string
  date: Date
}): UpdaterFeed {
  const entry = {
    signature: input.signature,
    url: assetURL(input.repository, input.version, input.archive)
  }
  return {
    version: input.version,
    notes: input.notes,
    pub_date: input.date.toISOString(),
    platforms: Object.fromEntries(UPDATER_PLATFORMS[input.target].map((key) => [key, entry]))
  }
}

export function expandHome(path: string, home: string): string {
  if (path === '~') return home
  return path.startsWith('~/') ? join(home, path.slice(2)) : path
}

/** Where the private key's password is kept: `name.password` beside `name.key`. */
export function passwordPath(keyPath: string): string {
  return keyPath.replace(/\.key$/, '.password')
}

/** The one Developer ID Application identity `security find-identity -v -p codesigning` lists. */
export function developerIdentity(listing: string): string {
  const names = uniq(
    [...listing.matchAll(/"(Developer ID Application: [^"]+)"/g)].map((match) => match[1] ?? '')
  )
  const [name] = names
  if (names.length === 1 && name) return name
  if (names.length === 0) {
    throw new Error('No Developer ID Application certificate is in the keychain')
  }
  throw new Error(
    `Several Developer ID Application certificates; set APPLE_SIGNING_IDENTITY to one of:\n${names.join('\n')}`
  )
}

/** What `notarytool submit --wait --output-format json` prints. */
export const notarySubmissionSchema = v.object({ id: v.string(), status: v.string() })

/** The Cargo package version in a `Cargo.toml`: the first top-level `version` key. */
export function cargoVersion(manifest: string): string | undefined {
  return /^version\s*=\s*"([^"]+)"/m.exec(manifest)?.[1]
}
