# Browser architecture

```text
IDE / language client
        |
        | JSON-RPC and file updates
        v
LuaLsWorkerClient
        |
        | postMessage
        v
Web Worker
  - direct LuaLS transport
  - periodic scheduler polling
  - Emscripten virtual filesystem
  - Wasmoon Lua 5.4 + lpeglabel
        |
        v
LuaLS Lua providers and analysis engine
```

The worker serializes every command and scheduler poll, preventing re-entrant
access to the Lua state. Outbound JSON-RPC messages are emitted individually as
worker events. Server-initiated LSP requests must be answered by the IDE client.

LuaLS runtime assets are packaged into one gzip-compressed JSON bundle to avoid
hundreds of browser requests. The bundle contains LuaLS scripts, metadata,
locales, the Bee shims, bootstrap, and exact
upstream commit metadata.

Workspace files live under `/workspace`; LuaLS assets live under `/luals` and
port code under `/port` in Emscripten FS.
