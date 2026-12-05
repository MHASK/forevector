# @onnich/core

Editor engine for [Onnich](https://onnich.com): the CanvasKit (Skia WASM) renderer, Taffy layout, the framework-agnostic editor with undo and selection, the Figma Plugin API compatibility layer, the AI/MCP tool definitions, clipboard and vector conversion, and format-neutral document I/O.

It depends on `@onnich/scene-graph`, `@onnich/pen`, `@onnich/kiwi`, and `@onnich/fig`, and keeps browser DOM out so it runs in the app, the CLI, the MCP server, and headless scripts alike.

The root entry is the editor: `createEditor` and its types. Everything else comes from the subpaths listed in `package.json` `exports`, for example `@onnich/core/io`, `@onnich/core/geometry`, and `@onnich/core/canvaskit`, and each name has exactly one of them.

Scripts get two globals through `compileScript` from `@onnich/core/tools`: `figma`, the Figma Plugin API over a document, and `onnich` (`OnnichAPI` from `@onnich/core/onnich-api`), what Onnich adds to it in the same style, such as making a component behave as a Reka UI control:

```ts
import { FigmaAPI } from '@onnich/core/figma-api'
import { compileScript } from '@onnich/core/tools'

await compileScript(`
  const set = figma.currentPage.findOne((n) => n.name === 'Switch')
  onnich.setBehaviour(set, { kind: 'switch', values: { value: 'State' } })
`)(new FigmaAPI(graph))
```

- Source and issues: https://github.com/MHASK/forevector

MIT License.
