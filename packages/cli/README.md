# Tomadora CLI

<!-- Forevector: rebranded; the CLI runs from the Tomadora source. -->

Headless command line for [Tomadora](https://tomadora.com) and `.fig` files: inspect documents and layers, query with XPath, export to PNG, JPG, WEBP, SVG, PDF, PPTX, JSX, HTML, or `.fig`, import HTML/CSS/Tailwind, lint design files, analyze and extract design tokens, and script documents through `eval` with a Figma Plugin API-compatible `figma` global and a `tomadora` global for what Tomadora adds, such as component behaviours and slots.

From a Tomadora checkout (the command is `tomadora`):

```sh
bun packages/cli/src/index.ts --help
bun packages/cli/src/index.ts eval design.fig -c "return figma.currentPage.children.length"
```

Inspection commands support `--json` for automation. The MCP server is in [`packages/mcp`](../mcp).

- Agent skill, with the commands agents use most: [`skills/tomadora`](../../skills/tomadora/SKILL.md)
- Source and issues: https://github.com/MHASK/forevector

Apache 2.0. See [LICENSE](../../LICENSE) and [NOTICE](../../NOTICE).
