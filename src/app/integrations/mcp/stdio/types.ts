/**
 * Forevector: MCP servers a person adds that run on this computer over their standard streams,
 * on the desktop only. The editor keeps each server's name, switch and command line; the desktop
 * app keeps what the person approved, the variables' values included, and runs a server only as
 * approved (`desktop/src/host/user_mcp.rs`).
 */
export type MCPStdioServerID = `mcps-${string}`

export interface MCPStdioServer {
  id: MCPStdioServerID
  name: string
  enabled: boolean
  /** A launcher such as `npx`, or the full path to a program. */
  command: string
  args: string[]
  /** The names of its environment variables; their values stay with the desktop app. */
  envKeys: string[]
}

export interface MCPStdioSettings {
  version: 1
  servers: MCPStdioServer[]
}

/** What the desktop app holds of an approval, without the variables' values. */
export interface MCPStdioApproval {
  command: string
  args: string[]
  envKeys: string[]
}

/** A server as the person edits it: arguments and variables as text. */
export interface MCPStdioDraft {
  id: MCPStdioServerID | null
  name: string
  command: string
  /** Words separated by spaces, quoted where a word holds one. */
  args: string
  /** `NAME=value`, one per line; empty on an existing server keeps its variables. */
  env: string
  enabled: boolean
}
