import { expect, test } from 'bun:test'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  LIBGIT2_CLARIFICATION,
  NOTICED_ARTIFACTS,
  type NoticedArtifact
} from '#release/notices/artifacts'
import { aboutConfig, writeReleaseNotices } from '#release/notices/rust'

import { resolveWorkspaceRoot } from '@open-pencil/package-artifacts-tools'

test("a release source without an artifact's package writes no notices for it", async () => {
  // An older tag built again, from before the package existed: no crate, no deny.toml.
  const root = await mkdtemp(join(tmpdir(), 'release-'))
  const artifact: NoticedArtifact = {
    name: 'engine.wasm',
    manifest: 'packages/engine/crate/Cargo.toml',
    deny: 'packages/engine/deny.toml',
    targets: ['wasm32-unknown-unknown'],
    directory: 'packages/engine',
    notices: 'wasm/THIRD-PARTY-NOTICES.md'
  }

  await expect(writeReleaseNotices(root, [artifact])).resolves.toBeUndefined()
  expect(await Bun.file(join(root, artifact.directory, artifact.notices)).exists()).toBe(false)
})

test("a release source from before the artifact's license policy writes no notices for it", async () => {
  // An older tag of the desktop app: its crate, but no deny.toml yet.
  const root = await mkdtemp(join(tmpdir(), 'release-'))
  const artifact: NoticedArtifact = {
    name: 'desktop',
    manifest: 'desktop/Cargo.toml',
    deny: 'desktop/deny.toml',
    targets: ['x86_64-unknown-linux-gnu'],
    directory: 'desktop',
    notices: 'generated/THIRD-PARTY-NOTICES.md'
  }
  await mkdir(join(root, 'desktop'), { recursive: true })
  await writeFile(join(root, artifact.manifest), '[package]\nname = "desktop"\n')

  await expect(writeReleaseNotices(root, [artifact])).resolves.toBeUndefined()
  expect(await Bun.file(join(root, artifact.directory, artifact.notices)).exists()).toBe(false)
})

// Forevector: the desktop app compiles in libgit2, which its crate's metadata leaves out.
test('the desktop notices carry libgit2’s own license, accepted for its crate alone', () => {
  const desktop = NOTICED_ARTIFACTS.find((artifact) => artifact.manifest === 'desktop/Cargo.toml')
  if (!desktop) throw new Error('no desktop artifact')
  const config = Bun.TOML.parse(aboutConfig(['MIT', 'Apache-2.0'], desktop)) as {
    accepted: string[]
    'libgit2-sys': {
      accepted: string[]
      clarify: { license: string; files: { path: string; license: string; checksum: string }[] }
    }
  }

  expect(config.accepted).toEqual(['MIT', 'Apache-2.0'])
  const libgit2 = config['libgit2-sys']
  expect(libgit2.accepted).toEqual(['GPL-2.0-only WITH GCC-exception-2.0'])
  expect(libgit2.clarify.license).toBe(
    '(MIT OR Apache-2.0) AND GPL-2.0-only WITH GCC-exception-2.0'
  )
  expect(libgit2.clarify.files).toContainEqual({
    path: 'libgit2/COPYING',
    license: 'GPL-2.0-only WITH GCC-exception-2.0',
    checksum: 'e0938121c0554985fe17196ac38fc590d149268e9c46e0c0e7a2eae1354fae71'
  })
})

test('an artifact without clarifications gets the config it always did', () => {
  const wasm = NOTICED_ARTIFACTS.find((artifact) =>
    artifact.targets.includes('wasm32-unknown-unknown')
  )
  if (!wasm) throw new Error('no wasm artifact')
  expect(aboutConfig(['MIT'], wasm)).toBe(
    [
      'accepted = ["MIT"]',
      'targets = ["wasm32-unknown-unknown"]',
      'ignore-build-dependencies = true',
      'ignore-dev-dependencies = true'
    ].join('\n')
  )
})

test('the libgit2 checksums were taken from the libgit2-sys the lockfile builds', async () => {
  // A new libgit2-sys may change these files: take their checksums again, from its crate.
  const root = await resolveWorkspaceRoot(import.meta.dir)
  const lock = await Bun.file(join(root, 'Cargo.lock')).text()
  expect(lock).toContain('name = "libgit2-sys"\nversion = "0.18.8+1.9.7"')

  const registry = join(process.env.HOME ?? '', '.cargo', 'registry', 'src')
  const sources = await Array.fromAsync(
    new Bun.Glob('*/libgit2-sys-0.18.8+1.9.7').scan({ cwd: registry, onlyFiles: false })
  ).catch(() => [])
  for (const source of sources) {
    for (const file of LIBGIT2_CLARIFICATION.files) {
      const bytes = await Bun.file(join(registry, source, file.path)).arrayBuffer()
      const hasher = new Bun.CryptoHasher('sha256')
      hasher.update(bytes)
      expect(`${file.path} ${hasher.digest('hex')}`).toBe(`${file.path} ${file.checksum}`)
    }
  }
})
