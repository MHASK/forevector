#!/usr/bin/env bun
import { defineCommand, runMain } from 'citty'

import { COMMANDS } from './commands'

const { version } = await import('../package.json')

const main = defineCommand({
  meta: {
    // Forevector: the command is `tomadora`; `openpencil` stays installed as an alias.
    name: 'tomadora',
    description:
      'Tomadora CLI — inspect, export, and lint design documents, and drive the running app',
    version
  },
  subCommands: COMMANDS
})

void runMain(main)
