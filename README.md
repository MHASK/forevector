# Tomadora

[![Apache 2.0 license](https://img.shields.io/badge/license-Apache_2.0-blue)](LICENSE)

Tomadora is an open-source design tool for teams that host their own work. It runs on the web and
as a desktop app, edits in real time with everyone on the file, and keeps every file on a server you
run.

- **Design editor.** Frames, auto layout, components and variants, variables with modes, text
  styles, vector editing, images and video fills, and prototyping. It opens and saves `.fig` files.
- **Team server.** Workspaces, teams and projects with roles, invitations, comments, version
  history and file storage in your own S3-compatible bucket. Self-hosted only: nothing is sent to a
  third-party service.
- **Real-time collaboration.** Live cursors, presence and follow, through the team server or peer to
  peer.
- **Motion.** Keyframes on layers and video fills, with a timeline.
- **Brand and checks.** A brand kit per workspace, and design checks that flag layers off the
  system.
- **Built for agents.** An MCP server and a command-line tool expose the editor to AI agents and
  scripts: read and change the open file, import HTML or SVG, export images, run checks.

## Install

Download the desktop app from [Releases](https://github.com/MHASK/forevector/releases), or run the
web editor from source.

## Run from source

Tomadora needs [Bun](https://bun.sh) 1.4.4 or newer.

```sh
git clone https://github.com/MHASK/forevector.git
cd forevector
bun install
bun run dev            # web editor at http://localhost:1420
bun run tauri dev      # desktop app
```

## Host a team server

A local team server, with Postgres, storage, email capture and TURN in Docker:

```sh
bun packages/cloud/deploy/forevector/dev.ts up     # http://localhost:8787
bun packages/cloud/deploy/forevector/dev.ts down
```

For a public server, [`packages/cloud/deploy/forevector/`](packages/cloud/deploy/forevector/) has the
Compose file, the server configuration, and an example of the environment it reads. Google sign-in
is optional; see [`google-sign-in.md`](packages/cloud/deploy/google-sign-in.md).

## Agents and the command line

```sh
bun packages/cli/src/index.ts --help              # open, convert, export and inspect files
bun packages/cli/src/index.ts tool list           # the editor tools agents can call
```

With the editor running, an MCP client connects through the MCP server in
[`packages/mcp`](packages/mcp) and works on the open file.

## Repository

| Path | What it holds |
|---|---|
| `src/` | The editor app (Vue) |
| `desktop/` | The desktop shell (Tauri) |
| `packages/core`, `packages/scene-graph`, `packages/vue` | Editing, the document model, and the UI kit |
| `packages/cloud`, `packages/collab` | The team server and real-time collaboration |
| `packages/fig`, `packages/html-engine`, `packages/pen` | File formats and import |
| `packages/cli`, `packages/mcp` | The command line and the MCP server |

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for how to set up,
test and send a change.

## License

Apache 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE); third-party notices are in
[LICENSES](LICENSES). The Tomadora name and logo are trademarks: see [TRADEMARKS.md](TRADEMARKS.md).
