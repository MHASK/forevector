# @onnich/std

Onnich's own standard library, beside [es-toolkit](https://es-toolkit.dev): small helpers every Onnich package needs that es-toolkit doesn't have. It has no dependencies and runs in browsers, Node, Bun, and Cloudflare Workers.

| Import | What it has |
| --- | --- |
| `@onnich/std/timing` | Lengths of time (`SECOND_MS` to `DAY_MS`), deadline tiers (`DEADLINE_MS`), `withDeadline`, `untilAborted`, `anySignal`, `sleep`, and retry backoff (`BACKOFF`, `backoffDelay`). |
| `@onnich/std/random` | `randomHex`, `randomInt`, and `randomIndex`, from `crypto.getRandomValues`. |
| `@onnich/std/arrays` | `appendAll`, `insertAll`, `minOf`, and `maxOf`, which never spread an array into arguments, so large inputs don't overflow the stack. |
| `@onnich/std/json` | The `JSONValue`, `JSONObject`, `JSONArray`, and `JSONPrimitive` types. |
| `@onnich/std/errors` | `errorMessage`, `toError`, and `isAbortError`, for whatever was thrown. |
| `@onnich/std/records` | `isRecord` and the `UnknownRecord` type, for reading objects before validating them. |
| `@onnich/std/async` | `createDeferred`; `createMutex`, whose holders take turns and stop waiting when their signal aborts; and `createKeyedMutex`, a mutex for each key that is dropped once idle. |
