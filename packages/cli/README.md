# Onnich CLI

<!-- Rebranded; the CLI runs from the Onnich source. -->

Headless command line for [Onnich](https://onnich.com) and `.fig` files: inspect documents and layers, query with XPath, export to PNG, JPG, WEBP, SVG, PDF, PPTX, JSX, HTML, or `.fig`, import HTML/CSS/Tailwind, lint design files, analyze and extract design tokens, and script documents through `eval` with a Figma Plugin API-compatible `figma` global and a `onnich` global for what Onnich adds, such as component behaviours and slots.

From a Onnich checkout (the command is `onnich`):

```sh
bun packages/cli/src/index.ts --help
bun packages/cli/src/index.ts eval design.fig -c "return figma.currentPage.children.length"
```

Inspection commands support `--json` for automation. The MCP server is in [`packages/mcp`](../mcp).

- Agent skill, with the commands agents use most: [`skills/onnich`](../../skills/onnich/SKILL.md)
- Source and issues: https://github.com/MHASK/forevector

Apache 2.0. See [LICENSE](../../LICENSE) and [NOTICE](../../NOTICE).
