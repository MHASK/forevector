import { defineCommand } from 'citty'

import type { FindNodesResult } from '@open-pencil/core/tools'

import { pageOptions } from '#cli/app/target'
import { printNodeResults } from '#cli/format'
import { loadToolResult } from '#cli/tool-data'

export default defineCommand({
  meta: { description: 'Find nodes by name, text or type' },
  args: {
    file: {
      type: 'positional',
      description: 'Document file path (omit to connect to running app)',
      required: false
    },
    name: { type: 'string', description: 'Node name (partial match, case-insensitive)' },
    // Forevector: text layers by their words, as the layers panel's search finds them.
    text: { type: 'string', description: 'Text layer content (partial match, case-insensitive)' },
    type: { type: 'string', description: 'Node type: FRAME, TEXT, RECTANGLE, INSTANCE, etc.' },
    limit: { type: 'string', description: 'Max results (default: 100)', default: '100' },
    ...pageOptions('current page'),
    json: { type: 'boolean', description: 'Output as JSON' }
  },
  async run({ args }) {
    const data = await loadToolResult<FindNodesResult>(
      args.file,
      'find_nodes',
      {
        name: args.name,
        text: args.text,
        type: args.type?.toUpperCase(),
        limit: args.limit ? Number(args.limit) : undefined
      },
      args
    )

    if (args.json) {
      console.log(JSON.stringify(data, null, 2))
      return
    }

    printNodeResults(data.nodes, data.count)
  }
})
