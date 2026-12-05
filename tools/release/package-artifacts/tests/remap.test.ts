import { describe, expect, test } from 'bun:test'

import { remapPathFlags, withRustflags } from '#package-artifacts/remap'

const env = { HOME: '/Users/someone' }

describe('remapPathFlags', () => {
  test('names the home, toolchain, workspace, and target folders neutrally, inner ones last', () => {
    expect(
      remapPathFlags({ root: '/Users/someone/work/app', targetDir: '/scratch/target', env })
    ).toEqual([
      '--remap-path-prefix=/Users/someone=/home',
      '--remap-path-prefix=/Users/someone/.rustup=/rustup',
      '--remap-path-prefix=/Users/someone/.cargo=/cargo',
      '--remap-path-prefix=/Users/someone/work/app=/build',
      '--remap-path-prefix=/scratch/target=/build/target'
    ])
  })

  test("takes Cargo's and rustup's folders from the environment", () => {
    const flags = remapPathFlags({
      root: '/w',
      env: { ...env, CARGO_HOME: '/opt/cargo', RUSTUP_HOME: '/opt/rustup' }
    })
    expect(flags).toContain('--remap-path-prefix=/opt/cargo=/cargo')
    expect(flags).toContain('--remap-path-prefix=/opt/rustup=/rustup')
    expect(flags).toHaveLength(4)
  })
})

describe('withRustflags', () => {
  const flags = ['--remap-path-prefix=/a b=/build']

  test('encodes the flags so a path may hold spaces', () => {
    expect(withRustflags(flags, {})).toEqual({
      CARGO_ENCODED_RUSTFLAGS: '--remap-path-prefix=/a b=/build'
    })
  })

  test('keeps the flags already set, from either variable, and adds each flag once', () => {
    expect(withRustflags(flags, { RUSTFLAGS: '-C  debuginfo=0' })).toEqual({
      CARGO_ENCODED_RUSTFLAGS: ['-C', 'debuginfo=0', ...flags].join('\u001f')
    })
    const encoded = ['-Copt-level=z', ...flags].join('\u001f')
    expect(withRustflags(flags, { CARGO_ENCODED_RUSTFLAGS: encoded, RUSTFLAGS: '-g' })).toEqual({
      CARGO_ENCODED_RUSTFLAGS: encoded
    })
  })
})
