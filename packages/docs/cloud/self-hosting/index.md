---
title: Self-hosting Onnich Cloud
description: Run your own Onnich Cloud server with PostgreSQL and an S3-compatible bucket, as a Node process, in Docker, or on Cloudflare Workers.
---

# Self-hosting Onnich Cloud

Onnich Cloud is one Node 22+ process in front of PostgreSQL 15 or later and an S3-compatible object store, with optional SMTP for email. The same process serves the API, the collaboration relay, the editor, and the server's own pages for signing in, account security, and administration. It also runs on [Cloudflare Workers](./cloudflare) with the same configuration. People connect to it from the editor as described in [Onnich Cloud](/cloud/).

## Run It with Docker

The repository's [`Dockerfile`](https://github.com/MHASK/forevector/blob/main/packages/cloud/deploy/Dockerfile) builds an image with the server and the editor and pages it serves. Build it from the repository root, once the HTML engine's WebAssembly module is built there, which needs Rust:

```sh
bun run --filter @onnich/html-engine build:wasm
docker build -f packages/cloud/deploy/Dockerfile -t onnich-cloud .
```

Give it the [configuration](#configure) through a mounted TOML file and the environment:

```sh
docker run -p 8787:8787 \
  -v ./tomadora-cloud.toml:/etc/onnich/tomadora-cloud.toml:ro \
  -e ONNICH_CLOUD_CONFIG=/etc/onnich/tomadora-cloud.toml \
  --env-file .env \
  onnich-cloud
```

The image serves its own editor and pages from `/app/site`, so leave `ONNICH_CLOUD_SITE_DIR` out of the `.env` it is given, or the variable points the server somewhere the container does not have. It listens on port 8787, and reports health from `GET /ready`. `docker run … onnich-cloud node services.mjs` runs the [services server](./ai-services) instead.

To try it on one machine, [`compose.self-hosted.yml`](https://github.com/MHASK/forevector/blob/main/packages/cloud/deploy/compose.self-hosted.yml) builds the image and runs it with PostgreSQL, SeaweedFS for storage, and Mailpit for email, configured by [`self-hosted/tomadora-cloud.toml`](https://github.com/MHASK/forevector/blob/main/packages/cloud/deploy/self-hosted/tomadora-cloud.toml):

```sh
cd packages/cloud/deploy
BETTER_AUTH_SECRET=$(openssl rand -hex 32) docker compose -f compose.self-hosted.yml up
```

Open `http://localhost:8787` and sign up; the confirmation email is at `http://localhost:8025`. Its storage keys and passwords are fixed development values, and it answers only on this machine, so set up your own database, storage, and email for a server other people use.

## Build from Source

From a checkout of the repository:

```sh
bun install
bun run build:packages
bunx playwright install --with-deps chromium     # draws the demo document's shader fills
bun run build:cloud                              # writes dist-cloud/: the editor and the server's pages
bun --filter @onnich/cloud build:standalone # writes packages/cloud/dist-standalone/
```

`dist-standalone/` bundles the server's dependencies, so copy the whole directory, together with `dist-cloud/`, to a host that has Node 22 or later but no `node_modules`. Start the server with `node dist-standalone/server.mjs`.

## Configure

Settings live in a TOML file; environment variables supply secrets and tell the server where that file and the site build are and where to listen.

1. Copy [`tomadora-cloud.example.toml`](https://github.com/MHASK/forevector/blob/main/packages/cloud/deploy/tomadora-cloud.example.toml) and set at least:
   - `deployment.public_url`: the address the server answers on, for example `https://cloud.example.com`;
   - `[object_storage]`: the bucket's endpoint, region, and name.
2. Copy [`.env.example`](https://github.com/MHASK/forevector/blob/main/packages/cloud/deploy/.env.example) and set:
   - `ONNICH_CLOUD_CONFIG`: the path to the TOML file;
   - `ONNICH_CLOUD_SITE_DIR`: the path to `dist-cloud/`. Without it the server still runs its API, but the editor and the sign-in, account, and administration pages answer 404, and it warns at startup;
   - the secrets the TOML names, by default `DATABASE_URL`, `BETTER_AUTH_SECRET`, `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY`, plus `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APPLE_PRIVATE_KEY`, `GITHUB_CLIENT_SECRET`, `S3_SESSION_TOKEN`, `ONNICH_CLOUD_SMTP_USER`, and `ONNICH_CLOUD_SMTP_PASSWORD` when their sections are enabled.
3. Start the server with the environment loaded, for example `node --env-file=.env dist-standalone/server.mjs`.

Use `{ from_env = "CUSTOM_NAME" }` in the TOML to read a secret from a different variable. A missing required secret stops startup and names the variable without printing a value.

The server migrates the database before it accepts requests and listens on `PORT` (default `8787`) and `HOST` (default `0.0.0.0`). `GET /ready` reports readiness.

[Access and Features](./features) covers the settings that decide who uses the server and how: guests, embedding, your name on its pages, editor versions, terms, connected apps, and a community gallery.

## Reverse Proxy

- Terminate TLS in front of the server and the object store, on stable hostnames.
- Forward WebSocket upgrades for `/api/collaboration/relay`, and for `/api/agent-pairing/relay` where `deployment.agent_pairing` is on. Collaboration tickets name the relay at `public_url` with a `ws:` or `wss:` scheme; set `[collaboration] relay_url` when clients reach it elsewhere.
- The object store must accept presigned uploads from the editor's origins: allow `PUT` and `GET` from `public_url` and any `trusted_origins` in its CORS rules, with the `Range` request header, which Home uses to read a document's preview without downloading the whole file.

## The First Administrator

Set `[authentication.enrollment] mode = "approval"` for a controlled deployment: a verified identity then creates a pending request that an administrator reviews. Startup never grants roles, so bootstrap the first operator from a repository checkout that can reach the server's database. The command needs only `DATABASE_URL`, and refuses a database the server's version has not migrated yet:

```sh
DATABASE_URL=postgres://… bun --filter @onnich/cloud admin approve owner@example.com
# after that person signs in once
DATABASE_URL=postgres://… bun --filter @onnich/cloud admin grant owner@example.com
```

From then on, deployment administrators approve requests and grant or revoke the role in the server's administration pages, which ask for two-step sign-in first; keep the command for when no administrator can sign in. Deployment administrators are separate from workspace administrators.

Deployment administrators can see what every document on the server looks like: **Documents** and **Reports** in the console show the thumbnail each document was last saved with, along with its kind, owner, when it last changed, and who beyond its workspace can open it, through the community gallery or a share link. They can also download any saved document, to open it in the app without changing the original; **Activity** records each download. Say so in your privacy policy.

