/**
 * Forevector: an MCP client transport over a stdio server the desktop app runs for the editor
 * (`startHostProgram({ kind: 'mcpStdio' })`): JSON-RPC messages one per line each way, as the MCP
 * stdio transport has them. The app passes the server's output on as it came, so lines are put
 * back together here.
 */
import {
  isJSONRPCNotification,
  isJSONRPCRequest,
  isJSONRPCResponse,
  type JSONRPCMessage,
  type Transport
} from '@modelcontextprotocol/client'

import { toError } from '@open-pencil/std/errors'

import type { HostChild, HostHandlers, HostProgram } from '@/app/tauri/host'

import type { MCPStdioServerID } from './types'

function isJSONRPCMessage(value: unknown): value is JSONRPCMessage {
  return isJSONRPCRequest(value) || isJSONRPCNotification(value) || isJSONRPCResponse(value)
}

/** Starts a host program; the app's own in the editor, a fake in tests. */
export type StartHostProgram = (program: HostProgram, handlers: HostHandlers) => Promise<HostChild>

/** The most stderr kept, for the message when the server ends before it answers. */
const STDERR_KEPT = 2000

export class HostStdioTransport implements Transport {
  onclose?: () => void
  onerror?: (error: Error) => void
  onmessage?: (message: JSONRPCMessage) => void

  private child: HostChild | null = null
  private buffer = ''
  private closed = false
  stderr = ''

  constructor(
    private readonly server: MCPStdioServerID,
    private readonly start_: StartHostProgram
  ) {}

  async start(): Promise<void> {
    if (this.child) throw new Error('The MCP server has started already.')
    this.child = await this.start_(
      { kind: 'mcpStdio', server: this.server },
      {
        onStdout: (data) => this.read(data),
        onStderr: (data) => {
          this.stderr = (this.stderr + data).slice(-STDERR_KEPT)
        },
        onClose: () => this.ended()
      }
    )
  }

  private read(data: string): void {
    this.buffer += data
    let index: number
    while ((index = this.buffer.indexOf('\n')) !== -1) {
      const line = this.buffer.slice(0, index).replace(/\r$/, '')
      this.buffer = this.buffer.slice(index + 1)
      if (!line.trim()) continue
      try {
        const message = JSON.parse(line) as unknown
        if (isJSONRPCMessage(message)) this.onmessage?.(message)
        else this.onerror?.(new Error('The server wrote a line that is not a JSON-RPC message.'))
      } catch (error) {
        this.onerror?.(toError(error))
      }
    }
  }

  private ended(): void {
    if (this.closed) return
    this.closed = true
    this.child = null
    this.onclose?.()
  }

  async send(message: JSONRPCMessage): Promise<void> {
    if (!this.child) throw new Error('The MCP server is not running.')
    await this.child.write(`${JSON.stringify(message)}\n`)
  }

  async close(): Promise<void> {
    const child = this.child
    this.child = null
    if (child) await child.kill().catch(() => undefined)
    this.ended()
  }
}
