import { chmod, mkdir } from 'node:fs/promises'
import { homedir, platform } from 'node:os'
import { dirname, join } from 'node:path'

import { AUTOMATION_HTTP_PORT } from '@open-pencil/core/constants'

/**
 * Platform-specific paths for the MCP server's Unix domain socket
 * and the discovery JSON file.
 *
 * Socket directory layout (overridable via OPENPENCIL_MCP_SOCKET):
 *   macOS:   ~/Library/Application Support/com.touchstage.forevector/
 *   Linux:   $XDG_RUNTIME_DIR/tomadora/  (fallback: ~/.tomadora/)
 *   Windows: %LOCALAPPDATA%\com.touchstage.forevector\  (fallback: ~\AppData\Local\…)
 *
 * Forevector: on macOS and Windows the folder is the desktop app's own data folder, named for its
 * bundle identifier, since another app may own one named `Tomadora`. A server from before keeps
 * its files under an old name, `Tomadora` or `OpenPencil` (`openpencil` on Linux), where
 * `readDiscoveryFile` still looks (`getLegacyDiscoveryPaths`).
 *
 * On Windows, Unix domain sockets are unavailable — the server uses TCP only.
 *
 * Discovery file: at the platform-default path above, UNLESS
 * OPENPENCIL_MCP_DISCOVERY_PATH is set (see getDiscoveryPath()). The socket
 * override (OPENPENCIL_MCP_SOCKET) never moves the discovery file — it is
 * recorded in the discovery file's `socketPath` field so clients read it
 * from the well-known location.
 * Socket file:     <socketDir>/mcp.sock  (or the override path)
 *
 * A server on another port than the default keeps its own files, `mcp-<port>.sock` and
 * `mcp-<port>.json`, so it runs beside one on the default port. A client reaches the server whose
 * port `OPENPENCIL_MCP_PORT` names, or the default one's (see `mcpFilesPort`).
 *
 * IMPORTANT: getSocketDir() returns the directory that contains the socket
 * file. It does NOT always contain the discovery file — when
 * OPENPENCIL_MCP_SOCKET is set, the discovery file stays at getPlatformDir().
 */

// Forevector: the app's own folder (`identifier` in `desktop/tauri.conf.json`), with the names
// servers from before used, newest first.
const DIR_NAMES: DirNames = { unix: 'tomadora', macos: 'com.touchstage.forevector' }
const LEGACY_DIR_NAMES: readonly DirNames[] = [
  { unix: 'tomadora', macos: 'Tomadora' },
  { unix: 'openpencil', macos: 'OpenPencil' }
]

interface DirNames {
  /** The folder's name on Linux and other Unix systems. */
  unix: string
  /** Its name on macOS and Windows. */
  macos: string
}

/** The name a server's runtime files share: `mcp`, or `mcp-<port>` off the default port. */
function runtimeName(port: number): string {
  return port > 0 && port !== AUTOMATION_HTTP_PORT ? `mcp-${port}` : 'mcp'
}

/**
 * The port whose files a client reads: `OPENPENCIL_MCP_PORT`, or the default port's when it is
 * unset or not a port.
 */
export function mcpFilesPort(): number {
  const text = process.env.OPENPENCIL_MCP_PORT?.trim() ?? ''
  const port = /^\d+$/.test(text) ? Number(text) : 0
  return port > 0 && port <= 65535 ? port : AUTOMATION_HTTP_PORT
}

const isMacOS = platform() === 'darwin'
const isWindows = platform() === 'win32'

/**
 * Returns the platform-specific default directory for MCP runtime files,
 * ignoring OPENPENCIL_MCP_SOCKET. The discovery file always lives here so
 * clients can find it at a well-known location regardless of socket overrides.
 * Creates the directory (with restrictive permissions) if it does not exist.
 *
 * The 0o700 mode restricts permissions on Unix. On Windows, mkdir ignores
 * the mode and uses default ACLs — directory access is controlled by the
 * filesystem, not the permission bits.
 */
async function getPlatformDir(): Promise<string> {
  const dir = platformDirNamed(DIR_NAMES)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  if (!isWindows) await chmod(dir, 0o700)
  return dir
}

/** The platform directory for MCP runtime files under `names`, without creating it. */
function platformDirNamed(names: DirNames): string {
  if (isMacOS) return join(homedir(), 'Library', 'Application Support', names.macos)
  if (isWindows) {
    const localAppData = process.env.LOCALAPPDATA?.trim()
    return localAppData
      ? join(localAppData, names.macos)
      : join(homedir(), 'AppData', 'Local', names.macos)
  }
  // Linux / other Unix
  const xdgRuntime = process.env.XDG_RUNTIME_DIR?.trim()
  return xdgRuntime ? join(xdgRuntime, names.unix) : join(homedir(), `.${names.unix}`)
}

/**
 * Returns the directory for the MCP socket file.
 *
 * When OPENPENCIL_MCP_SOCKET is set, its dirname is used as the socket
 * directory. When unset, the platform default from getPlatformDir() is used.
 * Creates the directory (with restrictive permissions) if it does not exist.
 *
 * NOTE: The discovery file always lives at getPlatformDir(), regardless of
 * OPENPENCIL_MCP_SOCKET. This function should NOT be used to locate it.
 */
export async function getSocketDir(): Promise<string> {
  const socketOverride = process.env.OPENPENCIL_MCP_SOCKET?.trim()

  if (socketOverride) {
    const dir = dirname(socketOverride)
    // Create missing parents with restrictive permissions. Do NOT chmod
    // existing directories — the override path is user-controlled and
    // may be in a shared directory (e.g. /tmp for tests).
    await mkdir(dir, { recursive: true, mode: 0o700 })
    return dir
  }

  return getPlatformDir()
}

/**
 * Returns the full path to the MCP Unix domain socket.
 *
 * On macOS/Linux: <socketDir>/mcp.sock
 *
 * When OPENPENCIL_MCP_SOCKET is set, its value is returned directly
 * (no directory resolution needed).
 */
export async function getSocketPath(port: number = mcpFilesPort()): Promise<string> {
  const socketOverride = process.env.OPENPENCIL_MCP_SOCKET?.trim()
  if (socketOverride) {
    // Ensure the override directory exists. getSocketDir() creates the
    // directory for the custom socket path (dirname of the override).
    await getSocketDir()
    return socketOverride
  }

  const dir = await getSocketDir()
  return join(dir, `${runtimeName(port)}.sock`)
}

/**
 * Returns the full path to the MCP discovery JSON file.
 *
 * The discovery file lives at the platform-default location so clients can
 * find it without knowing whether OPENPENCIL_MCP_SOCKET is set. It contains
 * the actual socket path (which may be overridden) in its `socketPath` field,
 * so clients read the discovery file to learn where to connect — not the other
 * way around.
 *
 * Set OPENPENCIL_MCP_DISCOVERY_PATH to relocate the discovery file (e.g. to a
 * temp directory for test isolation). The desktop app reads the platform
 * default via its own path computation (src/app/automation/mcp/spawn.ts) and
 * does not honor this override, so it is primarily useful for tests and
 * standalone server invocations. The parent directory is created (0o700) so
 * writeDiscoveryFile's atomic temp-then-rename succeeds.
 */
export async function getDiscoveryPath(port: number = mcpFilesPort()): Promise<string> {
  const override = process.env.OPENPENCIL_MCP_DISCOVERY_PATH?.trim()
  if (override) {
    const dir = dirname(override)
    await mkdir(dir, { recursive: true, mode: 0o700 })
    return override
  }
  const dir = await getPlatformDir()
  return join(dir, `${runtimeName(port)}.json`)
}

/**
 * Forevector: the discovery files servers from before the folder's renames keep, under its old
 * names, newest first, which clients read when the current one names no running server. None
 * when OPENPENCIL_MCP_DISCOVERY_PATH names the file. Nothing is created.
 */
export function getLegacyDiscoveryPaths(port: number = mcpFilesPort()): string[] {
  if (process.env.OPENPENCIL_MCP_DISCOVERY_PATH?.trim()) return []
  const current = platformDirNamed(DIR_NAMES)
  return (
    LEGACY_DIR_NAMES.map(platformDirNamed)
      // On Linux the folder kept its name.
      .filter((dir) => dir !== current)
      .map((dir) => join(dir, `${runtimeName(port)}.json`))
  )
}

/**
 * Returns true if the current platform supports Unix domain sockets.
 * Unix domain sockets are available on macOS, Linux, and other POSIX
 * platforms but not on native Windows. WSL is detected as Linux.
 */
export function platformHasUnixSockets(): boolean {
  return !isWindows
}

/**
 * Returns the platform name for display purposes.
 */
export function platformName(): 'macos' | 'linux' | 'windows' | 'other' {
  if (isMacOS) return 'macos'
  if (isWindows) return 'windows'
  if (platform() === 'linux') return 'linux'
  return 'other'
}

export {
  APP_RPC_DEADLINE_MS,
  APP_WAIT_DEADLINE_MS,
  CLIENT_RPC_DEADLINE_MS,
  SERVER_RPC_DEADLINE_MS,
  SLOW_APP_RPC_DEADLINE_MS,
  isSlowRPC,
  rpcDeadlines
} from './deadlines'
