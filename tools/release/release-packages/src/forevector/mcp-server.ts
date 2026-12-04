#!/usr/bin/env bun
/**
 * Forevector: Tomadora's MCP server as the desktop app ships it. `packages/mcp`'s HTTP server is
 * compiled with Bun into one executable per architecture, which `tauri build` puts beside the app's
 * own executable (`bundle.externalBin`), so a release starts it with nothing installed
 * (`desktop/src/host/bundled.rs`). It is the code `bun run packages/mcp/src/index.ts` runs in
 * development, resolved the same way, so it builds after `build:packages`: some packages resolve
 * to their built files (`mcpServerBuildCommand`).
 *
 *   bun tools/release/release-packages/src/forevector/mcp-server.ts --target <triple> --out <dir>
 *
 * Beside the executables it writes the notices the app carries for them (`mcp-notices.ts`).
 * `--runtime current` compiles with the Bun that runs this script, as one changed and built from
 * source, for this Mac's architecture: how the notices let anyone relink the server.
 */
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'

import * as v from 'valibot'

import { resolveWorkspaceRoot, runCommand } from '@open-pencil/package-artifacts-tools'

import {
  bundledPackages,
  bunLicense,
  carriesRevisions,
  mcpServerNotices,
  NOTICES_FILE,
  runtimeRevisions
} from './mcp-notices.ts'

/** The executable's name in the app: `MCP_SERVER` in `desktop/src/host/bundled.rs`. */
export const MCP_SERVER_NAME = 'tomadora-mcp'

/**
 * The Bun runtime each macOS architecture's server is compiled with. Bun's default x64 build needs
 * AVX2; the baseline one runs on every Intel Mac and under Rosetta, and a server that relays
 * messages needs no more speed than it has.
 */
const BUN_TARGETS = {
  'aarch64-apple-darwin': 'bun-darwin-arm64',
  'x86_64-apple-darwin': 'bun-darwin-x64-baseline',
  // Forevector: the Linux app (`linux.ts`), on the baseline build for the same reason.
  'x86_64-unknown-linux-gnu': 'bun-linux-x64-baseline'
} as const satisfies Record<string, Bun.Build.CompileTarget>

type Architecture = keyof typeof BUN_TARGETS
export const SERVER_TARGETS = [...Object.keys(BUN_TARGETS), 'universal-apple-darwin'] as const
export type ServerTarget = Architecture | 'universal-apple-darwin'

function isServerTarget(text: string): text is ServerTarget {
  return (SERVER_TARGETS as readonly string[]).includes(text)
}

/** The architectures one build target carries. */
export function serverArchitectures(target: ServerTarget): Architecture[] {
  return target === 'universal-apple-darwin'
    ? ['aarch64-apple-darwin', 'x86_64-apple-darwin']
    : [target]
}

/**
 * The executables a build target needs, named as Tauri looks for an `externalBin`:
 * `<base>-<target triple>`. A universal build compiles each architecture under its own triple
 * before it bundles the universal file.
 */
export function serverFiles(base: string, target: ServerTarget): string[] {
  const triples =
    target === 'universal-apple-darwin' ? [...serverArchitectures(target), target] : [target]
  return triples.map((triple) => `${base}-${triple}`)
}

/** The command that builds the server for `target` into `outDir`, run from the workspace root. */
export function mcpServerBuildCommand(target: ServerTarget, outDir: string): string {
  const script = 'tools/release/release-packages/src/forevector/mcp-server.ts'
  return `bun ${script} --target ${target} --out ${JSON.stringify(outDir)}`
}

/** The `tauri build --config` that bundles the server built into `outDir`, and its notices. */
export function mcpServerBundleConfig(outDir: string) {
  return {
    bundle: {
      externalBin: [join(outDir, MCP_SERVER_NAME)],
      resources: { [join(outDir, NOTICES_FILE)]: `notices/${NOTICES_FILE}` }
    }
  }
}

/**
 * Which Bun runtime goes into the executable: Bun's release for each target, or `current`, the
 * Bun running this script, for this Mac's architecture alone.
 */
export type ServerRuntime = 'release' | 'current'

// What the bundle embeds ------------------------------------------------------------------------

/** A module that reads files through `createRequire(import.meta.url)`. */
const CREATE_REQUIRE = /createRequire\(import\.meta\.url\)/
/** A JSON file such a module requires. */
const JSON_REQUIRE = /\brequire\((["'])([^"']+\.json)\1\)/g
/** A WebAssembly file a module loads from beside itself, as Taffy loads its own. */
const WASM_URL = /new URL\((["'])(\.\/[\w.-]+\.wasm)\1,\s*import\.meta\.url\)/g

/**
 * A module's source with the files it reads from beside itself at run time made part of the
 * executable, which has no `node_modules` to read them from: JSON read through `createRequire`
 * becomes an import, and a WebAssembly file `new URL(…, import.meta.url)` names is embedded and
 * named by its path inside the executable. Null when the module reads none.
 */
export function embedRuntimeReads(source: string): string | null {
  const imports: string[] = []
  const nextName = () => `__tomadora_embedded_${imports.length}`
  let text = source
  if (CREATE_REQUIRE.test(text)) {
    text = text.replaceAll(JSON_REQUIRE, (_call, _quote, specifier: string) => {
      const name = nextName()
      imports.push(`import ${name} from ${JSON.stringify(specifier)} with { type: 'json' };`)
      return name
    })
  }
  text = text.replaceAll(WASM_URL, (_url, _quote, specifier: string) => {
    const name = nextName()
    imports.push(`import ${name} from ${JSON.stringify(specifier)} with { type: 'file' };`)
    return `Bun.pathToFileURL(${name})`
  })
  if (imports.length === 0) return null
  const shebang = text.startsWith('#!') ? text.slice(0, text.indexOf('\n') + 1) : ''
  return `${shebang}${imports.join('\n')}\n${text.slice(shebang.length)}`
}

/**
 * Reads what development reads differently: `?raw` imports, which Vite and Bun's runtime give as
 * the file's text, and the files `embedRuntimeReads` embeds.
 */
const embedPlugin: Bun.BunPlugin = {
  name: 'tomadora-mcp-embed',
  setup(build) {
    build.onResolve({ filter: /\?raw$/ }, (args) => ({
      path: Bun.resolveSync(args.path.slice(0, -'?raw'.length), args.resolveDir),
      namespace: 'raw'
    }))
    build.onLoad({ filter: /.*/, namespace: 'raw' }, async (args) => ({
      contents: `export default ${JSON.stringify(await readFile(args.path, 'utf8'))}`,
      loader: 'js'
    }))
    build.onLoad({ filter: /\.m?js$/ }, async (args) => {
      const contents = embedRuntimeReads(await readFile(args.path, 'utf8'))
      return contents === null ? undefined : { contents, loader: 'js' }
    })
  }
}

// Building ---------------------------------------------------------------------------------------

/** What the compiled server reads as set, whatever its environment holds. */
export const BUNDLED_DEFINE = { 'process.env.TOMADORA_MCP_BUNDLED': JSON.stringify('1') }

/** Compiles the server and returns the files the bundle read, relative to the working folder. */
async function compile(
  root: string,
  architecture: Architecture,
  outfile: string,
  runtime: ServerRuntime
): Promise<string[]> {
  const result = await Bun.build({
    entrypoints: [join(root, 'packages/mcp/src/index.ts')],
    compile: {
      // Without a target, Bun compiles with its own executable.
      target: runtime === 'current' ? undefined : BUN_TARGETS[architecture],
      outfile,
      // The app gives the server its settings in the environment alone; a `.env` or `bunfig.toml`
      // in the folder it starts in must not add any.
      autoloadDotenv: false,
      autoloadBunfig: false,
      autoloadTsconfig: false,
      autoloadPackageJson: false
    },
    // Names stay, so a stack trace in the server's error output reads.
    minify: { whitespace: true, syntax: true, identifiers: false },
    // The server knows it comes with the app (`BUNDLED_WITH_APP` in `packages/mcp/src/server.ts`).
    define: BUNDLED_DEFINE,
    plugins: [embedPlugin],
    metafile: true
  })
  if (!result.success) {
    throw new Error(`The MCP server did not compile:\n${result.logs.map(String).join('\n')}`)
  }
  return Object.keys(result.metafile?.inputs ?? {})
}

const STARTUP_TIMEOUT_MS = 20_000

/**
 * Starts the server as the app would, on a socket in a folder of its own, and waits for its
 * discovery file: the bundle loads every module it needs, and nothing it reads at run time is
 * missing. Only on a Mac that runs the executable's architecture.
 */
async function assertStarts(executable: string, version: string) {
  const dir = await mkdtemp(join(tmpdir(), 'tomadora-mcp-'))
  const { stdout } = await runCommand({ command: executable, args: ['--version'], cwd: dir })
  if (stdout.trim() !== version) {
    await rm(dir, { recursive: true, force: true })
    throw new Error(`${executable} is version ${stdout.trim()}, not ${version}`)
  }
  const discovery = join(dir, 'mcp.json')
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('OPENPENCIL_MCP_'))
  )
  const child = spawn(executable, [], {
    cwd: dir,
    stdio: ['pipe', 'ignore', 'pipe'],
    env: {
      ...env,
      PORT: '0',
      OPENPENCIL_MCP_SOCKET: join(dir, 'mcp.sock'),
      OPENPENCIL_MCP_DISCOVERY_PATH: discovery,
      OPENPENCIL_MCP_AUTH_TOKEN: randomBytes(16).toString('hex'),
      OPENPENCIL_MCP_ROOT: dir
    }
  })
  let stderr = ''
  child.stderr.on('data', (chunk: Buffer) => {
    stderr += chunk.toString()
  })
  // A program that fails to start ends here too, and the wait below reports its output.
  const exited = once(child, 'exit').catch(() => null)
  try {
    const deadline = Date.now() + STARTUP_TIMEOUT_MS
    for (;;) {
      if (
        await access(discovery).then(
          () => true,
          () => false
        )
      ) {
        await assertHealth(discovery, version)
        return
      }
      if (child.exitCode !== null || Date.now() > deadline) {
        throw new Error(`${executable} did not start:\n${stderr.trim()}`)
      }
      await Bun.sleep(100)
    }
  } finally {
    child.kill('SIGTERM')
    await exited
    await rm(dir, { recursive: true, force: true })
  }
}

const discoverySchema = v.pipe(v.string(), v.parseJson(), v.object({ socketPath: v.string() }))
const healthSchema = v.pipe(v.string(), v.parseJson(), v.looseObject({ version: v.unknown() }))

/**
 * The started server answers `/health` at the app's version, as a server that comes with the app:
 * naming no package to install it from.
 */
async function assertHealth(discovery: string, version: string) {
  // The check starts the server on its socket alone.
  const { socketPath } = v.parse(discoverySchema, await readFile(discovery, 'utf8'))
  const response = await fetch('http://localhost/health', { unix: socketPath })
  const health = v.parse(healthSchema, await response.text())
  if (health.version !== version || 'installCommand' in health) {
    throw new Error(`The MCP server answered /health with ${JSON.stringify(health)}`)
  }
}

/** The architecture of this Mac, as a build target names it. */
function hostArchitecture(): Architecture | null {
  // Forevector: a Linux build runs on the architecture it builds for, so it checks its server too.
  if (process.platform === 'linux') {
    return process.arch === 'x64' ? 'x86_64-unknown-linux-gnu' : null
  }
  if (process.platform !== 'darwin') return null
  if (process.arch === 'arm64') return 'aarch64-apple-darwin'
  return process.arch === 'x64' ? 'x86_64-apple-darwin' : null
}

/**
 * Builds the server's executables for `target` into `outDir`, with their notices, and returns the
 * `externalBin` they answer: the path without the target triple.
 */
export async function buildMCPServer(input: {
  root: string
  target: ServerTarget
  outDir: string
  runtime?: ServerRuntime
}): Promise<string> {
  const runtime = input.runtime ?? 'release'
  const base = join(input.outDir, MCP_SERVER_NAME)
  await mkdir(input.outDir, { recursive: true })
  const manifest = JSON.parse(await readFile(join(input.root, 'packages/mcp/package.json'), 'utf8'))
  const version = String(manifest.version)
  const host = hostArchitecture()
  if (runtime === 'current' && input.target !== host) {
    throw new Error(`--runtime current compiles for this Mac's architecture, ${host}, alone`)
  }
  // Bun compiles with a runtime of its own version, whose revisions the notices name.
  const revisions = runtimeRevisions()
  let inputs: string[] = []
  for (const architecture of serverArchitectures(input.target)) {
    const file = `${base}-${architecture}`
    await rm(file, { force: true })
    inputs = await compile(input.root, architecture, file, runtime)
    if (!carriesRevisions(await Bun.file(file).bytes(), revisions)) {
      throw new Error(
        `${file} holds another Bun runtime than ${revisions.bun}, which its notices name`
      )
    }
    if (architecture === host) await assertStarts(file, version)
    console.log(`MCP server ${version} for ${architecture}: ${file}`)
  }
  const notices = mcpServerNotices({
    revisions,
    bunLicense: bunLicense(revisions.bun),
    packages: bundledPackages(input.root, inputs, process.cwd()),
    lgpl: await readFile(join(input.root, 'LICENSES', 'LGPL-2.1-or-later.txt'), 'utf8')
  })
  await writeFile(join(input.outDir, NOTICES_FILE), notices)
  if (input.target === 'universal-apple-darwin') {
    const universal = `${base}-${input.target}`
    await rm(universal, { force: true })
    const slices = serverArchitectures(input.target).map(
      (architecture) => `${base}-${architecture}`
    )
    await runCommand({
      command: 'lipo',
      args: ['-create', ...slices, '-output', universal],
      cwd: input.outDir
    })
    if (host) await assertStarts(universal, version)
    console.log(`MCP server ${version} for both architectures: ${universal}`)
  }
  return base
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: { target: { type: 'string' }, out: { type: 'string' }, runtime: { type: 'string' } }
  })
  const runtime = values.runtime ?? 'release'
  if (runtime !== 'release' && runtime !== 'current') {
    throw new Error('--runtime takes release or current')
  }
  const target = values.target ?? hostArchitecture() ?? ''
  if (!isServerTarget(target)) {
    throw new Error(`--target takes one of ${SERVER_TARGETS.join(', ')}`)
  }
  const root = await resolveWorkspaceRoot(import.meta.dirname)
  await buildMCPServer({
    root,
    target,
    outDir:
      values.out ?? join(process.env.CARGO_TARGET_DIR ?? join(root, 'target'), 'tomadora-mcp'),
    runtime
  })
}
