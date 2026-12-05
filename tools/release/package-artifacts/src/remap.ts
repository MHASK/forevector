// Rustc writes source paths into what it builds (panic locations, `file!()`, debug
// info), and `strip` keeps the panic ones, so a module or app built here would carry the
// builder's home folder, user name, and checkout path. These flags name them neutrally instead.
import { homedir } from 'node:os'
import { join } from 'node:path'

/** The separator Cargo reads `CARGO_ENCODED_RUSTFLAGS` with, so a flag may hold spaces. */
const ENCODED_SEPARATOR = '\u001f'

export interface PathRemapOptions {
  /** The workspace root, which holds the crates and, unless moved, `target/`. */
  root: string
  /** Cargo's target directory, when it may be outside the root (`CARGO_TARGET_DIR`). */
  targetDir?: string
  env?: NodeJS.ProcessEnv
}

/**
 * `--remap-path-prefix` flags for this machine's folders: the home folder, rustup's and Cargo's
 * (registry sources and git checkouts), the workspace, and the target directory, as `/home`,
 * `/rustup`, `/cargo`, `/build`, and `/build/target`. rustc applies the last prefix that
 * matches, so a folder inside another comes after it.
 */
export function remapPathFlags({ root, targetDir, env = process.env }: PathRemapOptions): string[] {
  const home = env.HOME || env.USERPROFILE || homedir()
  const remaps: [string, string][] = [
    [home, '/home'],
    [env.RUSTUP_HOME || join(home, '.rustup'), '/rustup'],
    [env.CARGO_HOME || join(home, '.cargo'), '/cargo'],
    [root, '/build']
  ]
  if (targetDir) remaps.push([targetDir, '/build/target'])
  return remaps.map(([from, to]) => `--remap-path-prefix=${from}=${to}`)
}

/**
 * The variable that adds `flags` to every crate Cargo builds for the target: after the flags
 * `CARGO_ENCODED_RUSTFLAGS` or `RUSTFLAGS` already hold, which Cargo reads before any config
 * file's `rustflags` (the repository's `.cargo/config.toml` sets none).
 */
export function withRustflags(
  flags: readonly string[],
  env: NodeJS.ProcessEnv = process.env
): { CARGO_ENCODED_RUSTFLAGS: string } {
  const encoded = env.CARGO_ENCODED_RUSTFLAGS
  const existing = encoded
    ? encoded.split(ENCODED_SEPARATOR)
    : (env.RUSTFLAGS ?? '').split(/\s+/).filter((flag) => flag !== '')
  const added = flags.filter((flag) => !existing.includes(flag))
  return { CARGO_ENCODED_RUSTFLAGS: [...existing, ...added].join(ENCODED_SEPARATOR) }
}
