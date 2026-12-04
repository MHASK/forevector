#!/usr/bin/env node
import dedent from 'dedent'

import { startNodeCloudServer } from './server'

// Forevector: Tomadora's names, and its repository in place of upstream's guide.
if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(dedent`
    Usage: tomadora-cloud

    Runs Tomadora Cloud. Settings come from the environment:
      TOMADORA_CLOUD_CONFIG    the deployment TOML file (required)
      TOMADORA_CLOUD_SITE_DIR  the editor and portal build to serve
      TOMADORA_CLOUD_DEV_SITE_URL
                               a Vite dev server to serve them from instead (cloud:dev)
      PORT, HOST               where to listen (default 8787 on 0.0.0.0)
    plus the secrets the TOML names. See https://github.com/MHASK/forevector
  `)
  process.exit(0)
}

const cloud = await startNodeCloudServer()
console.log(`Tomadora Cloud listening on ${cloud.url}`)

function shutdown() {
  void cloud.stop().then(() => process.exit(0))
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
