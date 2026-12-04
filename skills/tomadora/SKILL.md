---
name: tomadora
description: Work with Figma .fig design files and the running Tomadora editor — inspect structure, query nodes, analyze design tokens, export PNG/SVG/PDF/JSX, and modify designs programmatically. Use when asked to open, inspect, export, analyze, or edit .fig files, or to control the running Tomadora app.
---

# Tomadora

Tomadora provides a CLI and MCP server for `.fig` design files and the running Tomadora editor.

Use two modes:

- **App mode** — connect to the running Tomadora editor by omitting the file argument.
- **Headless mode** — work with `.fig` files directly by passing a file path.

```bash
# App mode — operates on the document open in the editor
tomadora tree

# Headless mode — operates on a .fig file
tomadora tree design.fig
```

Use `tomadora --help`, per-command help (`tomadora <command> --help`), and the connected MCP server’s tool schemas to check the installed version’s capabilities; they are the current documentation.

## Variable formulas

Inside `eval`, use `tomadora.setVariableFormula('Spacing', 'large', '{base} * 2')` for numeric formulas or `tomadora.setVariableFormula('State', 'visible', '{viewport} > 1024 and not {loading}')` for Boolean formulas, which use `and`, `or`, `not` and number comparisons. Collections and variables must already exist. An optional fourth argument selects a mode by name; otherwise the default mode is edited. The call validates before mutation and returns the resolved value. Length formulas use stored pixels. The CSS stylesheet writes number formulas as `calc()`; design-token files hold the result with the formula in `$extensions`.

Variables follow Figma's plugin API: `figma.variables.getLocalVariables()`, `createVariable(name, collection, type)`, `variable.setValueForMode(modeId, value)`, and `node.setBoundVariable(field, variable)` with Figma's field names (`characters`, `width`, `paddingLeft`) and types; paint colours bind through `figma.variables.setBoundVariableForPaint` and shadow or blur fields through `figma.variables.setBoundVariableForEffect`. To bind as the layer panel does, use `tomadora.bindVariable(node, field, variable)` and `tomadora.unbindVariable(node, field)` with Tomadora’s field names (`text`, `visible`, `opacity`, `fills/0/color`, `effects/0/radius`): text content takes a text or number variable, shown as text; visibility a boolean or text one. `tomadora` also sets layout and text direction (`setLayoutDirection`, `setTextDirection`), OkHCL paint colors (`setFillOkHCL`, `setStrokeOkHCL`), writes styled text from Markdown (`await setTextMarkdown(text, markdown)`, or `set_text` with `markdown: true`), exposes instance swaps (`exposeInstanceSwap`), and reports font availability (`getFontStatus()`); booleans and flattening are Figma's `figma.union`, `subtract`, `intersect`, `exclude` and `figma.flatten`.

## Requirements

The Tomadora desktop app carries its own MCP server and starts it with the app; nothing else needs installing. While the app runs, it serves automation on this computer, at the port set in **Settings › MCP** (7600 unless changed):

- HTTP/RPC, which the CLI’s app mode uses: `http://127.0.0.1:7600`
- MCP Streamable HTTP: `http://127.0.0.1:7600/mcp`

Connect an agent once from **Settings › AI › Connect a terminal agent**, or add the app’s own launcher, `Tomadora mcp`, yourself (the path is the app’s program; on macOS `/Applications/Tomadora.app/Contents/MacOS/Tomadora`):

```bash
claude mcp add --scope user tomadora -- /Applications/Tomadora.app/Contents/MacOS/Tomadora mcp
codex mcp add tomadora -- /Applications/Tomadora.app/Contents/MacOS/Tomadora mcp
```

The launcher finds the running app by itself and needs no token, so the entry keeps working after Tomadora restarts. Add `--port <port>` after `mcp` when Settings › MCP moved the server off 7600.

The `tomadora` CLI is `packages/cli` in the Tomadora source. From a checkout, run it as `bun packages/cli/src/index.ts <command>`; the examples below call it `tomadora`.

## CLI Commands

```bash
tomadora --help
```

Common commands:

- `info` — document overview: pages, node counts, fonts
- `tree` — print hierarchy with types and sizes
- `pages` — list pages
- `node` — detailed node properties by ID
- `selection` — current selection from the running app
- `find` — find nodes by name/type
- `query` — XPath selectors for node search
- `variables` — list variables and collections
- `tokens` — variables as a CSS custom-property stylesheet, a Tailwind v4 theme, or W3C design token files (`--format dtcg --out <folder>`)
- `export` — export PNG/JPG/WEBP/SVG/PDF/JSX/.fig
- `convert` — convert between supported document formats
- `analyze` — colors, typography, spacing, repeated clusters
- `lint` — consistency, structure, and accessibility checks
- `formats` — supported document/export formats
- `eval` — execute JavaScript with the Figma Plugin API
- `tool` — list, describe, and call any MCP tool from the shell, in app or headless mode
- `documents` — list, open, create, save, close, and activate documents in the running app
- `undo` / `redo` — step back through your own (automation) changes in the running app
- `settings` — read and change editor settings in the running app

### Inspect

```bash
tomadora info design.fig
tomadora tree design.fig
tomadora tree --page "Components" --depth 3  # app mode
tomadora pages design.fig
tomadora node design.fig --id 1:23
tomadora node --id 1:23  # app mode
tomadora selection --json
tomadora variables design.fig
tomadora variables --collection "Colors" --type COLOR
tomadora tokens design.fig --format tailwind > theme.css
tomadora tokens design.fig --format dtcg --out tokens  # W3C design tokens; import_design_tokens reads them back
```

### Search and XPath query

```bash
tomadora find design.fig --name "Button"
tomadora find --type FRAME                          # app mode
tomadora find design.fig --type TEXT --page "Home"
tomadora find design.fig --name "Card" --type COMPONENT --limit 50

tomadora query design.fig "//FRAME"
tomadora query design.fig "//FRAME[@width < 300]"
tomadora query design.fig "//TEXT[contains(@name, 'Button')]"
tomadora query design.fig "//COMPONENT[@stackMode]"
tomadora query design.fig "//COMPONENT//FRAME//TEXT"
tomadora query "//FRAME[@width > 1000]"             # app mode
```

Common node types: `FRAME`, `TEXT`, `RECTANGLE`, `ELLIPSE`, `VECTOR`, `GROUP`, `COMPONENT`, `COMPONENT_SET`, `INSTANCE`, `SECTION`, `LINE`, `STAR`, `POLYGON`, `SLICE`, `BOOLEAN_OPERATION`.

### Export and convert

```bash
tomadora export design.fig -o hero.png
tomadora export -o hero.png                         # app mode
tomadora export design.fig --node 1:23 -s 2 -o button@2x.png
tomadora export design.fig -f jpg -q 85 -o preview.jpg
tomadora export design.fig -f svg --node 1:23 -o icon.svg
tomadora export design.fig -f pdf -o page.pdf
tomadora export design.fig -f fig -o roundtrip.fig
tomadora export design.fig -f jsx -o component.jsx
tomadora export design.fig -f jsx --style tailwind -o component.tsx
tomadora export design.pen -f storybook -o src/stories --watch  # stories + design images per component, re-exported on save
tomadora export 'src/**/*.pen' -f storybook --beside  # stories next to each design file
tomadora export design.fig --thumbnail --width 1920 --height 1080
tomadora export --page "Components" -o components.png

tomadora convert design.fig -o design.pen
tomadora formats
```

### Analyze and lint

```bash
tomadora analyze colors design.fig
tomadora analyze colors --similar --threshold 10     # app mode
tomadora analyze typography design.fig --group-by size
tomadora analyze spacing design.fig --grid 8
tomadora analyze clusters design.fig --min-count 3
tomadora lint design.fig
tomadora lint design.fig --json
tomadora lint design.fig --fix -o fixed.fig     # bind matching color variables, round to whole pixels
```

In MCP and AI chat, `lint` lists findings with their `fix` and `suggestions`; `lint_fix` applies the safe fixes, and the first suggestion of each finding with `suggestions: true`.

### Eval (Figma Plugin API)

Execute JavaScript against the document using a Figma Plugin API-compatible runtime:

```bash
tomadora eval design.fig -c 'figma.currentPage.findAll(n => n.type === "TEXT").length'

# App mode — modifies the live document in the editor
tomadora eval -c '
  const buttons = figma.currentPage.findAll(n => n.name === "Button");
  buttons.forEach(b => { b.cornerRadius = 8 });
  buttons.length + " buttons updated"
'

# Modify and save to the same file; text edits need the text's fonts loaded first, as in Figma
tomadora eval design.fig -w -c '
  const texts = figma.currentPage.findAll(n => n.type === "TEXT" && n.characters.length > 0);
  const fonts = texts.flatMap(t => t.getRangeAllFontNames(0, t.characters.length));
  await Promise.all(fonts.map(font => figma.loadFontAsync(font)));
  texts.forEach(t => { t.fontSize = 16 });
'

# Save to a different file
tomadora eval design.fig -o modified.fig -c '...'

# Read code from stdin
echo 'figma.currentPage.children.map(n => n.name)' | tomadora eval design.fig --stdin

# Style part of a text, and read how it is styled
tomadora eval design.fig -w -c '
  const title = figma.currentPage.findOne(n => n.type === "TEXT" && n.name === "Title");
  const fonts = [...title.getRangeAllFontNames(0, title.characters.length), { family: "Inter", style: "Bold" }];
  await Promise.all(fonts.map(font => figma.loadFontAsync(font)));
  title.setRangeFontName(0, 5, { family: "Inter", style: "Bold" });
  title.setRangeFills(0, 5, [{ type: "SOLID", color: { r: 0.9, g: 0.1, b: 0.1 } }]);
  title.getStyledTextSegments(["fontName", "fills"]).map(s => [s.characters, s.fontName.style])
'
```

Text edits follow Figma's font rule: anything that lays text out again (`characters`, `fontSize`, `fontName`, spacing, case, alignment, auto-resize, and the matching `setRange…` methods) throws `Cannot write to node with unloaded font` until `figma.loadFontAsync` has loaded every font the text uses, and a new font has to be loaded before it is set. A font that is not available rejects `loadFontAsync`; replace it with `fontName = { family, style }` in a loaded font. The built-in text tools load fonts themselves.

Text styles follow Figma's per-character model: `getStyledTextSegments(fields)` reads runs, `getRange…`/`setRange…` read and set font, size, fills, letter spacing, line height, decorations, text case, hyperlinks, text and fill style IDs, and bound variables for `[start, end)`, and a text's `fontSize`, `fontName`, `fills`, and similar read `figma.mixed` while characters differ. Check for it before using the value. Paints everywhere take Figma's shape: a solid `color` is `{ r, g, b }` with the alpha in `opacity`, and an image is `{ type: "IMAGE", imageHash, scaleMode: "FILL" | "FIT" | "CROP" | "TILE" }` with optional `rotation` and `scalingFactor`.

Next to `figma`, scripts get `tomadora`: what Tomadora adds to the Figma API, in its style. A main component can behave as a Reka UI control, by its own property and slot names:

```bash
tomadora eval design.fig -w -c '
  const set = figma.currentPage.findOne(n => n.type === "COMPONENT_SET" && n.name === "Switch");
  const thumb = set.findOne(n => n.name === "Thumb");
  const behaviour = tomadora.setBehaviour(set, "switch")
    .bindValue("value", "State")      // On/Off guessed from the variant values
    .bindPart("thumb", thumb);        // the frame becomes a slot
  behaviour.states = "Interaction";
  behaviour.missing                    // [] when the control is complete
'
```

`tomadora.behaviourKinds` lists every kind with its values and parts; `tomadora.getBehaviour(node)` reads one (a variant reads its set's); `tomadora.createSlot(frame)` makes a frame a slot. The `set_behaviour`, `get_behaviour`, and `create_slot` tools do the same over MCP, and design JSX writes controls with Reka's element names (`Switch.Root`, `Switch.Thumb`).

Comments people leave on the canvas are review feedback you can act on. Read the open ones, change the design, then answer and resolve each, naming yourself as the author:

```bash
tomadora eval design.fig -w -c '
  tomadora.getComments({ resolved: false }).map(c => ({ id: c.id, text: c.text, layer: c.node?.name }))
'
# after the change:
tomadora eval design.fig -w -c 'tomadora.getComment("c_…").reply("Title is 24px now", { author: "Design agent" }).resolve()'
```

`tomadora.addComment(text, { node, page, x, y, author })` leaves a new one. Over MCP the same is `list_comments`, `add_comment`, `reply_to_comment`, and `resolve_comment`. Comment text is Markdown.

Statuses say where a section, frame, component, or instance stands, from the document's own list. Read the list, find what is ready, and move a layer on once your work on it is done:

```bash
tomadora eval design.fig -c 'tomadora.statuses.map(s => s.name)'
tomadora eval design.fig -w -c 'tomadora.setStatus(figma.currentPage.findOne(n => n.name === "Checkout"), "In review")'
```

`tomadora.getStatus(node)` reads one. Over MCP the same is `list_statuses` and `set_status`.

A deck (`.deck`) is slides in sections. Over MCP, `get_deck` outlines it, `create_slides` and `move_slides` build its order, `set_slides` sets notes, skipping, and transitions, and `set_animations` makes layers steps of a slide's build; a slide's ID is the parent for what you draw on it. A duration or easing takes a value or a variable by name, as `{ "duration": { "variable": "Motion/Slow" } }`.

### Diff

Compare nodes and documents, and apply patches:

```bash
tomadora diff create design.fig --from 1:23 --to 1:87       # JSX attribute patch
tomadora diff jsx design.fig --from 1:23 --to 1:87          # JSX structure
tomadora diff show 1:24 design.fig --attributes 'rounded={8}' > fix.diff
tomadora diff apply fix.diff design.fig --dry-run           # fails on stale values
tomadora diff apply fix.diff design.fig --write
tomadora diff visual design.fig --from 1:23 --to 1:87 -o diff.png
tomadora diff files before.fig after.fig                    # exit 1 when different
```

### Control the running app

```bash
tomadora documents list --json                       # tab IDs, paths, pages
tomadora documents open designs/landing.fig          # new tab; --json returns target.documentId
tomadora documents new --path designs/draft.fig
tomadora documents activate tab-123 --page-id 0:4    # bring a tab to the front
tomadora documents save --document-id tab-123
tomadora documents close --document-id tab-123 --save   # or --discard; fails on unsaved changes otherwise
tomadora undo --document-id tab-123                  # also: redo
tomadora settings get --json
tomadora settings set editing.snapping.pixelGrid false
```

`tool` exposes every MCP tool, so the CLI is never limited to its dedicated commands:

```bash
tomadora tool list
tomadora tool describe set_fill                      # JSON Schema for the arguments
tomadora tool call set_fill --document-id tab-123 --args '{"id":"0:5","color":"#2563eb"}'
tomadora tool call create_page design.fig --args '{"name":"Icons"}' --write   # headless
```

Every command that reports structured data supports `--json` when appropriate.

## MCP Server

### Stdio MCP clients

Any MCP client that takes an `mcpServers` entry starts the app’s launcher (use the app’s program path, as above):

```json
{
  "mcpServers": {
    "tomadora": {
      "command": "/Applications/Tomadora.app/Contents/MacOS/Tomadora",
      "args": ["mcp"]
    }
  }
}
```

Settings › AI › Connect a terminal agent shows this entry with this computer’s path, and can add Tomadora to Claude Code, Claude Desktop, Codex, and Cursor for you.

### HTTP / Streamable HTTP

Clients that speak Streamable HTTP reach the server the app started at `http://127.0.0.1:7600/mcp`. Where no desktop app starts one, such as for the web editor run from source, start it from a Tomadora checkout:

```bash
export PORT=7600
export OPENPENCIL_MCP_ROOT=/path/to/files     # explicitly limit filesystem access

bun packages/mcp/src/index.ts                 # --help lists every setting
```

Authentication is enabled by default with an automatically generated token. `OPENPENCIL_MCP_AUTH_TOKEN` can supply an explicit non-empty token; an empty value disables authentication. If browser access needs CORS, set `OPENPENCIL_MCP_CORS_ORIGIN` to a trusted origin. Never combine wildcard CORS (`*`) with disabled authentication.

The desktop app’s server reaches files inside the folder set in **Settings › MCP**, your home folder unless changed. A server started by hand defaults the filesystem root to the home directory on Windows and the current working directory elsewhere; set `OPENPENCIL_MCP_ROOT` to an explicit narrow directory rather than relying on that default.

### MCP workflow

1. **Find or open a document** — `list_documents` for open tabs and their IDs; `open_document { path }` within the effective filesystem root (`list_recent_documents` lists recently opened files there), or `create_document {}` (`kind: "board"` or `"slides"`, or a `.jam` or `.deck` path, for a board or a deck). Pass `document_id` and `page_id` explicitly. A call that names none works on the document your MCP session last named, opened, created, or activated (at first, the active tab), so a tab the user brings to the front does not redirect it; `activate_document { document_id, page_id }` makes a document and page the ones your session works on. Nothing you do moves the user's own tab, page, selection, or view; they see you as an agent at work and can follow you.
2. **Read the rules** — before designing in a document, call `get_design_memory` and follow its rules and pinned style references; `get_brand` returns the team’s brand guide. When a person’s correction states a lasting rule, propose it with `suggest_design_rule`; a person accepts it. The server’s own instructions say the same and win where they differ.
3. **Query** — `get_page_tree`, `find_nodes`, `query_nodes`, `get_node`, `list_pages`, `get_current_page`.
4. **Inspect** — `get_jsx`, `diff_nodes`, `diff_pixels`, `describe`, `export_image`, `export_svg`, `export_pdf`.
5. **Modify** — `render`, `batch_update`, `update_node`, `set_fill`, `set_layout`, `create_shape`, `import_svg`, etc. To fill a layer with a photo, pass `set_image_fill` the file as `image_path` inside the MCP root rather than its Base64 as `image_data`, which a client can cut short. To fill a layer with a video clip (MP4, MOV, or WebM up to 300 MB), pass `set_video_fill` the clip as `video_path`, and a poster frame as `poster_path` if the first frame is not the one to show where the clip does not play (exports, thumbnails). For a flowchart, write it as Mermaid and call `import_mermaid { mermaid }`: it lays out FigJam shapes, sections, and connectors without overlaps and returns each node's layer id, instead of placing shapes and connectors by hand. When layers you created overlap, call `arrange { ids }`: it spreads them apart and keeps each near where it was. `arrange` also packs screens (`mode: "pack"`) and lays shapes out along the connectors joining them (`mode: "flow"` for flows, `"tree"` for hierarchies, `"radial"` for mind maps, `"network"` for relationship maps).
   A script layer is a frame whose children its Design JSX script builds from named values (`params.count`, `params.color`). `get_script` lists a page's script layers or reads one; `set_script { node_id, source?, params?, run? }` makes a frame a script layer or changes its script, and runs it unless `run` is `false`; `run_script { node_id, params? }` runs it again with new values. Change a script layer through its script rather than editing its children: the next run replaces them.
6. **Save/export** — `save_document`, `export_image`, `export_svg`, `export_pdf`, or CLI `export`.
7. **Close** — `close_document { document_id, unsaved }` closes a document tab after the workflow. With unsaved changes it fails unless `unsaved` is `"save"` or `"discard"`; automation never prompts in the app.

Use `undo` / `redo { document_id }` to step back your own changes. They refuse when the newest step was made by the user in the editor; never work around that. `get_settings` and `update_settings { settings }` read and change editor preferences such as theme, language, and snapping; they never expose credentials, models, or tool access.

### Browser-native WebMCP (experimental)

WebMCP is off by default. In **Settings › MCP › WebMCP**, choose **Inspect** for read-only tools or **Edit** for scoped changes. These controls are independent of local MCP settings. Supporting browsers expose inspection and undoable existing-layer/property and variable edits directly from the Tomadora workspace through `document.modelContext`, without an MCP server connection. Discover this browser surface separately: it excludes structural creation/deletion, arbitrary JS/JSX execution, external assets, filesystem operations, and credentials.

Calls capture the active document/page. Cancellation prevents an edit from starting but does not reverse an already committed edit; use editor undo instead. Atomic edits require at most 10,000 nodes and variables combined, including when these same tools run through app AI/MCP.

## Tool discovery

Users choose the tools the local server offers to agents in **Settings › MCP**, independently from the built-in AI chat’s tools in **Settings › Tool access**. MCP changes apply once the server restarts; connected agents keep working and see the changed list after they reconnect. Built-in AI changes apply to the next message. ACP and Pi agents use the MCP surface, not the direct-model AI tool selection. Tool switches are not a sandbox: enabled scripting tools can still perform operations whose dedicated tools are disabled.

Discover available tools and their arguments from the connected server or browser; availability varies by version and mode. Each tool's schema and execution/exposure metadata are authoritative. Numeric inputs accept numbers or numeric strings consistently, but reject non-finite values. Do not rely on a fixed tool count or a copied inventory.

> Tool availability can depend on server mode. `open_document`, `save_document`, and disk-writing export paths are scoped to the effective filesystem root; set it explicitly with `OPENPENCIL_MCP_ROOT`.

## Key tools for agents

- **`query_nodes`** — XPath selectors to find specific nodes without fetching the full tree.
- **`get_jsx`** — inspect any node as JSX in the same format accepted by `render`. Long JSX comes back outlined: deep layers are written with `keepChildren` and a comment naming their ID to read next, and rendering the outline with `replace_id` on that node keeps those layers' children.
- **`diff_nodes`** — compare two nodes as an appliable patch of JSX attributes; `preview_patch` previews setting attributes and `apply_patch` applies a patch only if the nodes still match it.
- **`diff_pixels`** — pixel diff between two rendered nodes; use it to confirm an edit changed only the intended region.
- **`describe`** — semantic analysis of role, visual style, layout, and design issues.
- **`batch_update`** — apply multiple node updates efficiently.
- **`export_image` / `export_svg` / `export_pdf`** — visual verification and deliverables. `export_svg` lists the effects SVG cannot draw, such as glass, in `warnings`; the SVG leaves them out.
- **`zoom_to_fit` / `set_viewport` / `get_viewport`** — your own view, which the user sees when they follow you; theirs never moves.
- **`get_codegen_prompt`** — retrieve Tomadora's current JSX/codegen guidance.
- **`undo` / `redo`** — revert or reapply your newest change; they refuse to touch the user's edits.
- **`list_documents` / `activate_document`** — discover open tabs and show the one you worked on.
- **`create_spec` / `get_spec` / `edit_spec`** — write design documentation as a spec: Markdown on the canvas, one layer per block, with `::instance{component="Button" variant="Primary"}` blocks that render real instances. Read with `get_spec`, then change part of it with `edit_spec`'s `old_string`/`new_string`.

## JSX Rendering

Read [Design authoring](references/design-authoring.md) before creating or modifying JSX designs. This bundled reference is generated from Core's authoring guidance, tested examples, and renderer metadata—the same reference used by chat and codegen prompts.

Use the `render` tool for JSX strings. Use only the APIs exposed by the installed `eval` environment; native library exports are not automatically scripting globals. The connected server's `get_codegen_prompt` provides its version's codegen and authoring guidance.

## Tips

- Omit the file path to work with the document open in the running Tomadora editor.
- Start with `info` or `get_page_tree` to understand the document.
- Use `tree --depth 2` or `query_nodes` to avoid overwhelming output on large files.
- Export specific nodes with `--node` for faster visual checks.
- Use `export_image` after changes to verify visual quality.
- The running editor shows each MCP session as an agent at the layers its tools touch, and follows it while it works when the user has Follow agents on. Leave the user's selection and view alone unless they ask to be shown something.
- Use `analyze colors --similar` to find near-duplicate colors.
- Use `tomadora tool call` for MCP tools without a dedicated CLI command, and `eval` for Figma Plugin API operations not covered by any tool.
- Use `--json` when piping CLI output to scripts.
- In app mode, `eval` and MCP modifications are reflected live in the editor.
