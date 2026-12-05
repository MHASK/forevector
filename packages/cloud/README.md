# @onnich/cloud

<!-- Onnich's names. -->
Optional, self-hostable Onnich Cloud: accounts, workspaces, immutable document revisions in
S3-compatible storage, sharing, enrollment, quotas, and transactional email. The editor stays
local-first and works without it.

## Subpaths

- `@onnich/cloud/contract` — Valibot network contracts and public types.
- `@onnich/cloud/client` — discovery, authentication, device authorization, and the typed client.
- `@onnich/cloud/email` — Vue Email rendering.
- `@onnich/cloud/errors` — the PostHog error reporter Cloud uses, for services beside it; depends only on `posthog-node`.
- `@onnich/cloud/server` — runtime-neutral Hono routes and services with injected dependencies.
- `@onnich/cloud/runtime/node` — PostgreSQL, S3, SMTP, the HTTP listener, and workers.

## Running

The Node runtime reads one deployment TOML file named by `ONNICH_CLOUD_CONFIG` and resolves
secrets from the environment. Start from
[`deploy/tomadora-cloud.example.toml`](./deploy/tomadora-cloud.example.toml), then build and run
the server on Node 22 or later, installed from npm or built from a checkout:

```sh
npx -p @onnich/cloud onnich-cloud   # onnich-services runs the services server
bun --filter @onnich/cloud build:standalone && bun --filter @onnich/cloud start
```

The server migrates the database before it accepts requests. The self-hosting guide in
[`packages/docs/cloud/self-hosting/`](../docs/cloud/self-hosting/) covers building with the
portal, configuration, the editor address, operator commands, and upgrades;
[`deploy/README.md`](./deploy/README.md) covers local development and end-to-end tests, and
[`deploy/security.md`](./deploy/security.md) covers hardening. The design is described in
[Cloud Architecture](../docs/development/cloud.md).

## Tests

`bun run test:cloud` from the repository root type-checks the package and runs unit and PGlite
integration tests. `bun --filter @onnich/cloud test:e2e` runs the Docker Compose end-to-end
suite against PostgreSQL and SeaweedFS.
