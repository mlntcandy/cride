# CRIDE LuaLS browser runtime

This package runs the Lua portion of LuaLS inside Wasmoon and replaces its
Bee-based process architecture with:

- direct JSON-RPC calls from JavaScript;
- a synchronous, single-Lua-state `pub` implementation;
- an in-memory filesystem facade;
- editor-driven file events instead of native file watching;
- browser clocks and synthetic platform/process information.

The included Wasmoon 1.16.0 fork embeds Lua 5.4.5, links LuaLS's mandatory
`lpeglabel` C module, and registers it in each Lua state.

Detailed compatibility records:

- `docs/DEVIATIONS.md`: every source and behavioral deviation;
- `docs/ARCHITECTURE.md`: worker/runtime architecture;
- `docs/FEATURES.md`: tested and unsupported LSP features;
- `docs/UPSTREAM-UPDATES.md`: repeatable upstream update procedure;
- `patches/`: reviewable source-level patch representations.

All source inputs required for a reproducible browser build are contained in
this directory:

- `vendor/lua-language-server`: the pinned LuaLS `script`, `meta`, and `locale`
  trees packed into the worker asset bundle;
- `vendor/wasmoon`: the Wasmoon, Lua 5.4, and `lpeglabel` sources plus the
  matching generated JavaScript and WASM runtime;
- `src`: the Bee compatibility layer, LuaLS bootstrap, worker transport, and
  TypeScript host;
- `patches` and `docs`: reviewable deviations and update instructions.

Install dependencies and run smoke tests from the repository root:

```sh
npm install
npm run luals:smoke
```

The tests load the vendored LuaLS source from `vendor/lua-language-server`.
The smoke test verifies initialization, workspace loading, parsing, and semantic
hover over a local variable.

The matching generated Wasmoon JavaScript package and `glue.wasm` are checked
in as source inputs. Normal builds do not require Docker or Emscripten. Construct
the server with that generated WASM:

```ts
const server = await LuaLsWasmoon.create(assets, {
  wasmUri: '/wasm/luals-wasmoon.wasm',
  registerLpegLabel: true,
})
```

Copy `vendor/wasmoon/build/glue.wasm` to that URL. The project currently depends
on the matching local Wasmoon JS package because Emscripten-generated JS and WASM
must use the same import ABI.

## Browser worker build

```sh
npm run build:browser
```

This produces `build/browser/luals-worker.js`, `worker-client.js`, the matching
`glue.wasm`, and a gzip-compressed LuaLS asset bundle. The current bundle is
about 1.75 MB compressed and records the exact upstream commit in
`luals-assets.manifest.json`.

Build and deploy the runtime directly into CRIDE's frontend from the repository
root:

```sh
npm run luals:build
```

Rebuilding the custom Wasmoon fork is an upstream-maintenance operation. Its
JavaScript and WASM outputs must always be regenerated and updated together.

```ts
import { LuaLsWorkerClient } from './worker-client.js'

const client = new LuaLsWorkerClient(
  new Worker('/luals-worker.js', { type: 'module' }),
)

await client.init({
  assetsUrl: '/luals-assets.json.gz',
  wasmUrl: '/glue.wasm',
})

client.onMessage((message) => {
  // Forward notifications and server-initiated requests to the IDE's LSP client.
})

const initializeResponse = await client.request({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    processId: null,
    rootUri: 'file:///workspace',
    initializationOptions: {},
    capabilities: {},
    workspaceFolders: [{ uri: 'file:///workspace', name: 'workspace' }],
  },
})
```

## Remaining runtime work

1. Validate more LuaLS features against Lua 5.4, or update
   Wasmoon to Lua 5.5 if a real incompatibility appears.
2. Add cancellation and cooperative scheduling so large workspaces do not
   monopolize the Web Worker.

The pure-Lua filesystem path implementation is represented by a Lua table,
whereas native Bee paths are userdata. `patchLuaLsAsset()` applies two narrow
`fs-utility.lua` compatibility changes required by that representation.

Formatting remains unavailable unless the separate `code_format` native module
is also linked; parsing, diagnostics, navigation, completion, and hover depend
primarily on `lpeglabel`.
