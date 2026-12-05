# Onnich MCP server

<!-- Rebranded; the server ships inside the desktop app, not from npm. -->

Model Context Protocol server for [Onnich](https://onnich.com). It lets MCP clients such as Claude Code, Codex, and Cursor inspect and edit designs through the running app, reusing the same tool definitions as the built-in AI chat.

The desktop app carries this server and starts it itself. Agents connect through the app's own launcher, `Onnich mcp`, which **Settings › AI › Connect a terminal agent** adds for them. From a Onnich checkout:

```sh
bun packages/mcp/src/stdio.ts   # stdio transport for MCP clients (onnich-mcp)
bun packages/mcp/src/index.ts   # Streamable HTTP transport for browser extensions and scripts (onnich-mcp-http)
```

On macOS and Linux, local clients prefer a private Unix domain socket; Windows and unavailable sockets fall back to localhost TCP. File access is limited to the effective MCP root.

Streamable HTTP clients initialize with a POST, then open GET/SSE with the returned `Mcp-Session-Id`; DELETE ends the session. The server keeps at most 10 sessions and closes those idle for 15 minutes (`ONNICH_MCP_SESSION_IDLE_TIMEOUT_MS`, `0` disables). Running requests keep a session alive, an open SSE stream alone does not, and an expired session ID returns 404.

- Agent skill, with setup and the tools agents use most: [`skills/onnich`](../../skills/onnich/SKILL.md)
- Every setting: `--help` on either command
- Source and issues: https://github.com/MHASK/forevector

Apache 2.0. See [LICENSE](../../LICENSE) and [NOTICE](../../NOTICE).
