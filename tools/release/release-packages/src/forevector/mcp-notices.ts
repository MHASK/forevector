/**
 * Forevector: the notices the desktop app carries beside the MCP server it bundles
 * (`mcp-server.ts`). The server is compiled with Bun, so it holds the Bun runtime, which links
 * JavaScriptCore and TinyCC statically, both under the GNU LGPL. The LGPL asks for its text, a
 * notice that the libraries are in the executable, their source, and a way to relink the program
 * with a changed library; the notices give all four, with the licenses of the npm packages the
 * server's JavaScript bundles.
 */
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'

import * as v from 'valibot'

import { maxOf } from '@open-pencil/std/arrays'

/** The file the app carries, in its resources' `notices` folder (`mcpServerBundleConfig`). */
export const NOTICES_FILE = 'tomadora-mcp-NOTICES.md'

/** Where Tomadora's source is published, which the relinking steps build from. */
const SOURCE_REPOSITORY = 'https://github.com/MHASK/forevector'

/** The revisions of the Bun runtime the server is compiled with, and of the LGPL libraries in it. */
export interface RuntimeRevisions {
  bun: string
  /** Bun's own commit. */
  revision: string
  /** oven-sh/WebKit's commit: JavaScriptCore, as Bun patches it. */
  webkit: string
  /** oven-sh/tinycc's commit. */
  tinycc: string
}

/** The running Bun's revisions: a compiled server carries the runtime of the Bun that compiles it. */
export function runtimeRevisions(): RuntimeRevisions {
  const { webkit, tinycc } = process.versions
  if (!webkit || !tinycc)
    throw new Error('This Bun does not report its WebKit and TinyCC revisions')
  return { bun: Bun.version, revision: Bun.revision, webkit, tinycc }
}

/**
 * Whether `executable` holds the runtime `revisions` names: Bun keeps its libraries' revisions as
 * text in the binary, which `process.versions` reads.
 */
export function carriesRevisions(executable: Uint8Array, revisions: RuntimeRevisions): boolean {
  const text = Buffer.from(executable.buffer, executable.byteOffset, executable.byteLength)
  return [revisions.webkit, revisions.tinycc].every((revision) => text.includes(revision))
}

/** An npm package compiled into the server, or one of the workspace's forks, with its notices. */
export interface PackageNotice {
  name: string
  version: string
  license: string | null
  texts: string[]
  /** A workspace package built from a fork, which is not on npm. */
  fork: boolean
}

const manifestSchema = v.pipe(
  v.string(),
  v.parseJson(),
  v.object({
    name: v.optional(v.string()),
    version: v.optional(v.string()),
    // A license field that is not a string, as some old packages have, counts as none.
    license: v.optional(v.fallback(v.string(), ''))
  })
)

function readManifest(directory: string) {
  return v.parse(manifestSchema, readFileSync(join(directory, 'package.json'), 'utf8'))
}

/** The license and notice files at the top of a package. */
function noticeTexts(directory: string): string[] {
  return readdirSync(directory)
    .filter((entry) => /^(licen[cs]e|copying|notice)/i.test(entry))
    .filter((entry) => statSync(join(directory, entry)).isFile())
    .toSorted()
    .map((entry) => readFileSync(join(directory, entry), 'utf8'))
}

/**
 * The folder of the package a bundled file belongs to: the one under its last `node_modules`, or
 * a workspace package's folder. Null for a file of neither, such as a virtual module.
 */
function packageDirectory(root: string, file: string): string | null {
  const parts = file.split(sep)
  const modules = parts.lastIndexOf('node_modules')
  if (modules !== -1) {
    const length = parts[modules + 1]?.startsWith('@') ? modules + 3 : modules + 2
    return parts.slice(0, length).join(sep)
  }
  const [top, name] = relative(root, file).split(sep)
  return top === 'packages' && name ? join(root, top, name) : null
}

/**
 * The packages a build's inputs come from (`metafile`'s `inputs`, relative to `cwd`): every npm
 * package, with its license files, and the workspace packages built from a fork, such as Taffy,
 * whose release carries the notices of what it compiled in. The workspace's own code is
 * Tomadora's.
 */
export function bundledPackages(root: string, inputs: readonly string[], cwd: string) {
  const directories = new Set<string>()
  // Both by their real paths, as an install links packages into place.
  const realRoot = realpathSync(root)
  for (const input of inputs) {
    const file = resolve(cwd, input)
    if (!existsSync(file)) continue
    const directory = packageDirectory(realRoot, realpathSync(file))
    if (directory) directories.add(directory)
  }
  const notices = new Map<string, PackageNotice>()
  for (const directory of directories) {
    const inWorkspace = !directory.split(sep).includes('node_modules')
    if (inWorkspace && !existsSync(join(directory, 'release.json'))) continue
    const { name, version, license } = readManifest(directory)
    if (!name || !version) continue
    const texts = inWorkspace
      ? [readFileSync(join(directory, 'dist', 'THIRD-PARTY-NOTICES.md'), 'utf8')]
      : noticeTexts(directory)
    notices.set(`${name}@${version}`, {
      name,
      version,
      license: license || null,
      texts,
      fork: inWorkspace
    })
  }
  return [...notices.values()].toSorted((a, b) =>
    `${a.name}@${a.version}`.localeCompare(`${b.name}@${b.version}`)
  )
}

/** Bun's own license notice for `version`, kept beside this file as Bun's release ships it. */
export function bunLicense(version: string): string {
  const path = join(import.meta.dirname, 'notices', `bun-v${version}-LICENSE.md`)
  if (!existsSync(path)) {
    throw new Error(
      `Bun ${version} compiles the MCP server, and its license notice is missing: add ` +
        `https://github.com/oven-sh/bun/blob/bun-v${version}/LICENSE.md as ${path}`
    )
  }
  return readFileSync(path, 'utf8')
}

function fenced(text: string): string {
  const longest = maxOf([2, ...[...text.matchAll(/`+/g)].map(([run]) => run.length)])
  const fence = '`'.repeat(longest + 1)
  return `${fence}text\n${text.trimEnd()}\n${fence}`
}

/** The notices file's text. */
export function mcpServerNotices(input: {
  revisions: RuntimeRevisions
  bunLicense: string
  packages: readonly PackageNotice[]
  lgpl: string
}): string {
  const { revisions, packages } = input
  const { bun } = revisions
  return [
    '# Tomadora MCP server: third-party notices',
    '`tomadora-mcp`, the MCP server inside Tomadora’s desktop app (`Tomadora.app/Contents/MacOS/tomadora-mcp` on macOS), is Tomadora’s own code, under the Apache License 2.0, compiled with Bun ' +
      `${bun} into one executable. Besides that code it holds the Bun runtime, the libraries Bun links, and the npm packages listed below.`,
    '## LGPL libraries in the Bun runtime',
    'Bun links two libraries statically that are free software under the GNU Lesser General Public License: JavaScriptCore, from WebKit, whose LGPL files are under version 2 of that license or any later version (other files are under BSD-style licenses), and TinyCC, under version 2.1 or any later version. This executable uses both under version 2.1, whose text ends this file.',
    'Their complete source, at the revisions in this executable:',
    [
      `- JavaScriptCore (WebKit, as Bun patches it): https://github.com/oven-sh/WebKit/tree/${revisions.webkit}`,
      `- TinyCC: https://github.com/oven-sh/tinycc/tree/${revisions.tinycc}`,
      `- Bun ${bun}, which links them (MIT): https://github.com/oven-sh/bun/tree/${revisions.revision}`
    ].join('\n'),
    'To run this server with a changed JavaScriptCore or TinyCC:',
    [
      `1. Build Bun ${bun} from the source above with your changes; Bun’s steps are in its notice below.`,
      `2. Get Tomadora’s source at this app’s release from ${SOURCE_REPOSITORY}, and run \`bun install\` and \`bun run build:packages\` in it.`,
      '3. On a Mac of the architecture you want, compile the server with your Bun: `<your bun> tools/release/release-packages/src/forevector/mcp-server.ts --runtime current --out <folder>`.',
      '4. Replace `Tomadora.app/Contents/MacOS/tomadora-mcp` with `<folder>/tomadora-mcp-<architecture>-apple-darwin`, and sign the app again for your Mac: `codesign --force --deep --sign - Tomadora.app`.'
    ].join('\n'),
    'Nothing in Tomadora’s license keeps you from changing it for your own use or from reverse-engineering it to debug such changes.',
    `## Bun ${bun}`,
    fenced(input.bunLicense),
    '## npm packages',
    'The server’s JavaScript bundles the npm packages below, each at the version listed and under the license it is listed with.',
    ...packages.map(({ name, version, license, texts, fork }) =>
      [
        `### ${name} ${version}`,
        fork
          ? 'Compiled from a fork, with the notices its release carries'
          : `[npm](https://www.npmjs.com/package/${name}/v/${version}) · ${license ?? 'no license field'}`,
        ...(texts.length > 0 ? texts.map(fenced) : ['The package carries no license file.'])
      ].join('\n\n')
    ),
    '## GNU Lesser General Public License, version 2.1',
    fenced(input.lgpl)
  ].join('\n\n')
}
