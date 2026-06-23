# Updating upstream dependencies

1. Update a separate LuaLS checkout to the desired commit.
2. Replace `vendor/lua-language-server/script`, `meta`, and `locale` from that
   checkout, then update `vendor/lua-language-server/UPSTREAM.json`.
3. Run `npm run build:browser`. Asset packaging applies and validates the
   compatibility transformations in `src/luals-patches.ts`.
4. Run `npm run smoke` and `npm run smoke:worker`.
5. Audit new imports of `bee.*`, native C modules, subprocess APIs, and direct
   filesystem assumptions.
6. Compare LuaLS's bundled Lua version with Wasmoon's Lua 5.4 runtime.
7. Update `docs/DEVIATIONS.md` before accepting behavioral changes.

When updating Wasmoon, use an Emscripten SDK environment to run its vendored
`build.sh`, then run `npm install` and `npm run build` inside
`vendor/wasmoon`. Commit both the regenerated `dist` package and
`build/glue.wasm`; never update or deploy one without the other. This is an
upstream-maintenance operation and is not part of normal CRIDE builds.
