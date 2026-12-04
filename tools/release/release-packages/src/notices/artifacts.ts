import { basename, join } from 'node:path'

import { desktopTargets } from '#release/native/catalog'

/**
 * What a release ships with Rust crates compiled into it, and where each one's third-party
 * notices go. MIT, BSD, and Apache-2.0 require a redistributed binary to carry its crates'
 * copyright notices and license texts, and MPL-2.0 to say where their source is, so every
 * artifact that compiles crates in has an entry here.
 */
export interface NoticedArtifact {
  name: string
  /** The crate's manifest, relative to the workspace root. */
  manifest: string
  /** The `cargo deny` configuration whose license allowlist the notices accept. */
  deny: string
  /** The targets the artifact is built for; crates only other targets need are left out. */
  targets: readonly string[]
  /**
   * The directory that ships the notices, an npm package's for a package, and their path inside
   * it. The release writes them there before packing or bundling.
   */
  directory: string
  notices: string
  /** Forevector: crates whose license metadata leaves out code they compile in. */
  clarify?: readonly CrateClarification[]
}

/**
 * Forevector: a crate whose declared license leaves out what it compiles into the binary, such as
 * a vendored C library, stated as cargo-about's `clarify`: the license as compiled, and each file
 * that says so, checked against its SHA-256 so a changed file fails the notices rather than
 * shipping unread. `accepted` are licenses accepted for this crate alone, beyond `cargo deny`'s.
 */
export interface CrateClarification {
  crate: string
  /** An SPDX expression. */
  license: string
  accepted: readonly string[]
  files: readonly { path: string; license: string; checksum: string }[]
}

/**
 * Forevector: `libgit2-sys` declares only its bindings' `MIT OR Apache-2.0`, but builds the
 * vendored libgit2 into the desktop app (`desktop/src/git/`), which is GPL-2.0 with the linking
 * exception: its COPYING ships beside the bindings' license.
 */
export const LIBGIT2_CLARIFICATION: CrateClarification = {
  crate: 'libgit2-sys',
  license: '(MIT OR Apache-2.0) AND GPL-2.0-only WITH GCC-exception-2.0',
  accepted: ['GPL-2.0-only WITH GCC-exception-2.0'],
  files: [
    {
      path: 'LICENSE-MIT',
      license: 'MIT',
      checksum: '378f5840b258e2779c39418f3f2d7b2ba96f1c7917dd6be0713f88305dbda397'
    },
    {
      path: 'LICENSE-APACHE',
      license: 'Apache-2.0',
      checksum: 'a60eea817514531668d7e00765731449fe14d059d3249e0bc93b36de45f759f2'
    },
    {
      path: 'libgit2/COPYING',
      license: 'GPL-2.0-only WITH GCC-exception-2.0',
      checksum: 'e0938121c0554985fe17196ac38fc590d149268e9c46e0c0e7a2eae1354fae71'
    }
  ]
}

/**
 * The desktop app's Rust notices inside `desktop/`: generated, so the shared frontend archive
 * carries them to every native build, which bundles them (`native/frontend.ts`).
 */
export const DESKTOP_RUST_NOTICES = 'generated/THIRD-PARTY-NOTICES.md'

export const NOTICED_ARTIFACTS: readonly NoticedArtifact[] = [
  {
    name: 'html-engine.wasm',
    manifest: 'packages/html-engine/crate/Cargo.toml',
    deny: 'packages/html-engine/deny.toml',
    targets: ['wasm32-unknown-unknown'],
    directory: 'packages/html-engine',
    notices: 'wasm/THIRD-PARTY-NOTICES.md'
  },
  {
    name: 'OpenPencil desktop app',
    manifest: 'desktop/Cargo.toml',
    deny: 'desktop/deny.toml',
    targets: desktopTargets,
    directory: 'desktop',
    notices: DESKTOP_RUST_NOTICES,
    clarify: [LIBGIT2_CLARIFICATION]
  }
]

/**
 * Fails when a package that ships compiled crates lacks their notices in its prepared directory,
 * which the release writes with `notices` before `prepare`, so no release publishes the binary
 * without them. `packageDirectories` are the packages the release publishes.
 */
export async function assertNoticesPrepared(
  prepared: string,
  packageDirectories: readonly string[],
  artifacts: readonly NoticedArtifact[] = NOTICED_ARTIFACTS
): Promise<void> {
  for (const artifact of artifacts) {
    if (!packageDirectories.includes(artifact.directory)) continue
    const notices = join(prepared, basename(artifact.directory), artifact.notices)
    if (!(await Bun.file(notices).exists())) {
      throw new Error(`${artifact.directory} lacks ${artifact.notices}; run notices before prepare`)
    }
  }
}
