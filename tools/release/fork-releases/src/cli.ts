#!/usr/bin/env bun
import { resolve } from 'node:path'

import { defineCommand, runMain } from 'citty'

import { resolveWorkspaceRoot } from '@onnich/package-artifacts-tools'

import { fetchAll, fetchRelease } from './fetch'

await runMain(
  defineCommand({
    meta: {
      name: 'fork-release',
      description: 'Fetch the prebuilt builds that packages pin in release.json'
    },
    subCommands: {
      fetch: defineCommand({
        meta: {
          name: 'fetch',
          description: 'Fetch the release a package pins, or every pinned release in the workspace'
        },
        args: {
          package: { type: 'positional', required: false, description: 'Package directory' }
        },
        async run({ args }) {
          if (args.package) {
            const fetched = await fetchRelease(resolve(String(args.package)))
            if (fetched.length > 0) process.stdout.write(`Fetched ${fetched.join(', ')}\n`)
            return
          }
          await fetchAll(await resolveWorkspaceRoot(process.cwd()))
        }
      })
    }
  })
)
