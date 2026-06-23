# Deviations from upstream LuaLS and Wasmoon

This document is the compatibility ledger for the browser port. The asset
manifest records the exact upstream LuaLS commit used by each build.

## LuaLS source modifications

LuaLS is not maintained as a copied source fork here. Assets are read from an
upstream checkout and transformed during packaging. At commit
`f3b91ad4bea8825e52f1ac6849268fad45849c67`, two expressions in
`script/fs-utility.lua` are changed:

| Upstream expression | Browser-port expression | Reason |
| --- | --- | --- |
| `elseif type(path) == 'table' then` | `elseif path.type == 'dummy' then` | Native `bee.filesystem.path` values are userdata; the shim's paths are Lua tables. The upstream test otherwise mistakes every shim path for its in-memory dummy filesystem. |
| `if type(target) == 'table' then` immediately before the `dummyfs` cast in `fileSync` | `if target.type == 'dummy' then` | Same representation difference; without this change built-in metadata synchronization calls `Path:listDirectory()`, which does not exist. |

These transformations live in `src/luals-patches.ts`. Packaging should fail in
future if an upstream update removes or changes their target context.

## LuaLS startup and execution model

The upstream `main.lua` and `service.start()` path is not used. The port loads
`src/bootstrap.lua`, which:

- initializes LuaLS globals and providers;
- loads the complete `vm` module before providers, matching upstream
  `service.lua` initialization order;
- replaces encoded stdio/socket transport with direct Lua table messages;
- flushes `proto.methodQueue` immediately instead of waiting for the native
  event loop's one-millisecond batching timer;
- exposes explicit `handle`, `poll`, and file-event functions to JavaScript.
- exposes client and workspace readiness through the worker status command so
  browser clients can wait for configuration and builtin metadata before
  opening virtual documents.
- maps `await.sleep(0)` cooperative yields to `await.delay()`, avoiding a
  zero-duration native-timer dependency in semantic-token and similar providers.
- supplies no-op global Tracy profiling hooks because providers call them even
  when the native profiler is not useful in a browser build.
- filters native formatter capabilities only when an outgoing response result
  is a Lua table; LuaLS JSON `null` results are userdata sentinels.

`script/pub/pub.lua` and `script/brave/*` are replaced through `package.preload`.
Parser compilation, file loading, and cache cleanup execute synchronously in one
Lua state inside one Web Worker. There are no Bee worker threads or channels.

The browser asset loader accepts both raw gzip bytes and responses already
decoded by `Content-Encoding: gzip`. This is required for static servers such
as Vite that transparently serve `.gz` assets with content encoding metadata.

## Bee compatibility modules

`src/bee-shims.lua` supplies only the runtime surface used by the browser path:

- `bee.filesystem`: path manipulation, status, directory iteration, create,
  remove, and copy over Emscripten FS;
- `bee.platform`: reports synthetic Linux/wasm32 values to avoid Windows-only
  code paths;
- `bee.time`: browser wall and monotonic clocks;
- `bee.sys`: virtual executable/library paths and normalized `fullpath`;
- `bee.subprocess.get_id`: constant process ID `1` for cache naming;
- `filewatch`: explicit IDE-driven create/change/delete events;
- `pub`: synchronous work dispatch;
- `service.net`: inert stub because transport is direct messaging.

The port does not implement `bee.thread`, `bee.channel`, `bee.select`,
`bee.epoll`, `bee.socket`, native `bee.filewatch`, or process spawning.

## Wasmoon modifications

The vendored Wasmoon 1.16.0 source is based on commit
`4cf40cb6dc335bbdecf67fb8027dfb176146be34` and changes:

- links LuaLS's vendored `lpeglabel` C sources into `glue.wasm`;
- exports `wasmoon_open_lpeglabel`;
- registers `lpeglabel` in each newly created Lua state;
- removes obsolete Emscripten `NODEJS_CATCH_EXIT` and
  `NODEJS_CATCH_REJECTION` build settings rejected by current Emscripten.

The matching generated Wasmoon JavaScript and WASM must be deployed together;
stock Wasmoon JavaScript is not ABI-compatible with a WASM rebuilt by a newer
Emscripten toolchain.

## Deliberately unsupported or changed behavior

- Socket and stdio LSP modes are unavailable; JSON-RPC is passed by Web Worker
  messages.
- Native filesystem watching is unavailable; the IDE must submit file changes.
- Work is single-threaded inside the worker. Large requests cannot yet be
  preempted while Lua is executing.
- Formatting and name-style features requiring the native `code_format` module
  are unavailable. The bootstrap removes document, range, and on-type formatting
  providers from the initialize response.
- Native subprocess/CLI checking and documentation export are unavailable.
- Platform behavior follows Linux path rules regardless of the user's host OS.
- Process IDs and executable paths are synthetic.
- Workspace persistence is currently in-memory Emscripten FS only.

## Security boundary

Workspace Lua files are parsed, not executed during normal analysis. LuaLS
features that intentionally execute Lua—runtime plugins and executable Lua
configuration/library files—have not yet been comprehensively disabled. A web
IDE should not enable them for untrusted workspaces until a host policy is added.
