import type { StartHostProgram } from '@/app/integrations/mcp/stdio/transport'
import type { HostHandlers, HostProgram } from '@/app/tauri/host'

interface Request {
  id?: number | string
  method: string
  params?: { name?: string; arguments?: Record<string, unknown> }
}

/**
 * A desktop host that "runs" one tiny MCP server in memory: it answers `initialize`,
 * `tools/list` and `tools/call` one JSON line at a time, as a stdio server would.
 */
export function fakeStdioHost() {
  const started: HostProgram[] = []
  const start: StartHostProgram = (program, handlers: HostHandlers) => {
    started.push(program)
    const answer = (request: Request) => {
      if (request.id === undefined) return
      let result: unknown = {}
      if (request.method === 'initialize') {
        result = {
          protocolVersion: '2025-06-18',
          capabilities: { tools: {} },
          serverInfo: { name: 'fake', version: '1.0.0' }
        }
      } else if (request.method === 'tools/list') {
        result = {
          tools: [
            {
              name: 'echo',
              description: 'Says it back.',
              inputSchema: { type: 'object', properties: { text: { type: 'string' } } }
            }
          ]
        }
      } else if (request.method === 'tools/call') {
        const text = request.params?.arguments?.text
        result = {
          content: [{ type: 'text', text: `echo: ${typeof text === 'string' ? text : ''}` }]
        }
      }
      // Split in two, as a pipe may deliver it.
      const line = `${JSON.stringify({ jsonrpc: '2.0', id: request.id, result })}\n`
      handlers.onStdout?.(line.slice(0, 7))
      handlers.onStdout?.(line.slice(7))
    }
    return Promise.resolve({
      write: (data: string) => {
        for (const line of data.split('\n').filter(Boolean)) answer(JSON.parse(line) as Request)
        return Promise.resolve()
      },
      kill: () => {
        handlers.onClose?.({ type: 'close', code: 0, signal: null })
        return Promise.resolve()
      }
    })
  }
  return { start, started }
}
