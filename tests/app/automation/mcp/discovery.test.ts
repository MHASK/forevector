import { afterEach, describe, expect, test } from 'bun:test'
import { posix } from 'node:path'

import { BaseDirectory } from '@tauri-apps/api/path'

import { isRecord } from '@open-pencil/std/records'

import { computeExpectedDiscoveryPath, resolveDiscoveryPath } from '@/app/automation/mcp/discovery'

import { clearTauriMocks, mockTauriIPC } from '#tests/helpers/tauri/mocks'

const HOME = '/home/user'
const RUNTIME = '/run/user/1000'
const HOME_DISCOVERY = `${HOME}/.tomadora/mcp.json`
const RUNTIME_DISCOVERY = `${RUNTIME}/tomadora/mcp.json`
/** Where a server from before the folder was named for Tomadora keeps its file. */
const LEGACY_HOME_DISCOVERY = `${HOME}/.openpencil/mcp.json`

function useLinux(): void {
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { platform: 'Linux x86_64' }
  })
}

function useMac(): void {
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { platform: 'MacIntel' }
  })
}

/**
 * `runtime` is what `runtimeDir()` resolves to; throwing means the directory is unavailable.
 * `existing` lists the files that exist.
 */
async function mockDiscoveryPaths(
  runtime: () => string,
  existing: readonly string[] = []
): Promise<void> {
  await mockTauriIPC((cmd, args) => {
    if (cmd === 'plugin:path|resolve_directory') {
      const directory = isRecord(args) ? args.directory : undefined
      if (directory === BaseDirectory.Home) return HOME
      if (directory === BaseDirectory.Runtime) return runtime()
      return null
    }
    if (cmd === 'plugin:path|join') {
      const paths = isRecord(args) && Array.isArray(args.paths) ? args.paths : []
      return posix.join(
        ...paths.filter((segment): segment is string => typeof segment === 'string')
      )
    }
    if (cmd === 'plugin:fs|exists') return isRecord(args) && existing.includes(String(args.path))
    return null
  })
}

afterEach(async () => {
  await clearTauriMocks()
  Reflect.deleteProperty(globalThis, 'navigator')
})

describe('Linux MCP discovery path', () => {
  test('uses $XDG_RUNTIME_DIR/tomadora/mcp.json when the runtime directory is set', async () => {
    useLinux()
    await mockDiscoveryPaths(() => RUNTIME)

    await expect(computeExpectedDiscoveryPath()).resolves.toBe(RUNTIME_DISCOVERY)
  })

  test.each<[string, () => string]>([
    [
      'unavailable',
      () => {
        throw new Error('runtime directory is unset')
      }
    ],
    ['blank', () => ' \t ']
  ])('uses ~/.tomadora/mcp.json when the runtime directory is %s', async (_label, runtime) => {
    useLinux()
    await mockDiscoveryPaths(runtime)

    await expect(computeExpectedDiscoveryPath()).resolves.toBe(HOME_DISCOVERY)
  })

  test('uses the home discovery path when /health reports the runtime directory', async () => {
    useLinux()
    await mockDiscoveryPaths(() => {
      throw new Error('runtime directory is unset')
    })

    // The runtime directory is not inside home, so the unauthenticated /health
    // report cannot redirect the read there. The app has to compute it itself.
    await expect(resolveDiscoveryPath(RUNTIME_DISCOVERY)).resolves.toBe(HOME_DISCOVERY)
  })

  test('reads the file an older server keeps under the old name only when the current one is missing', async () => {
    useLinux()
    const unset = () => {
      throw new Error('runtime directory is unset')
    }
    await mockDiscoveryPaths(unset, [LEGACY_HOME_DISCOVERY])
    await expect(resolveDiscoveryPath()).resolves.toBe(LEGACY_HOME_DISCOVERY)

    await clearTauriMocks()
    await mockDiscoveryPaths(unset, [HOME_DISCOVERY, LEGACY_HOME_DISCOVERY])
    await expect(resolveDiscoveryPath()).resolves.toBe(HOME_DISCOVERY)
  })

  // Forevector: on macOS the app's own folder, as another app may own one named `Tomadora`.
  test('keeps the file in the app’s own folder on macOS, and reads the older folders newest first', async () => {
    useMac()
    const support = `${HOME}/Library/Application Support`
    const current = `${support}/com.touchstage.forevector/mcp.json`
    const renamed = `${support}/Tomadora/mcp.json`
    const legacy = `${support}/OpenPencil/mcp.json`
    const unset = () => {
      throw new Error('runtime directory is unset')
    }
    await mockDiscoveryPaths(unset, [legacy])
    await expect(computeExpectedDiscoveryPath()).resolves.toBe(current)
    await expect(resolveDiscoveryPath()).resolves.toBe(legacy)

    await clearTauriMocks()
    await mockDiscoveryPaths(unset, [renamed, legacy])
    await expect(resolveDiscoveryPath()).resolves.toBe(renamed)

    await clearTauriMocks()
    await mockDiscoveryPaths(unset, [current, renamed, legacy])
    await expect(resolveDiscoveryPath()).resolves.toBe(current)
  })
})
