# CRIDE

CRIDE is a browser-based IDE for [CC:Tweaked](https://tweaked.cc/) computers,
running straight from Minecraft. It gives your Lua projects a proper editor
without making you copy files back and forth or write everything in a tiny
computer terminal.

The mod has to be installed on both the server and client to function.

## What you get

- A file explorer and Monaco-powered code editor
- Lua autocomplete, diagnostics, hover info, and navigation
- A Lua REPL for poking at a running computer
- Support for computers, pocket computers, and wired networks
- A Development Modem for remote access without the need to have the computer GUI open
- And more

The IDE is served locally by the mod at `http://127.0.0.1:6174/` - there is no
cloud service or additional port forwarding to set up. Data is transferred over
Minecraft protocol between the game server and client.

## Using CRIDE

Join a world and run `/cride`. The editor opens in your browser and shows the
computers you can currently access.

You can access a computer by opening its screen, carrying a powered pocket
computer, or registering yourself with a Development Modem connected to a
computer's network. The modem can also be named, which is handy once the cable
situation gets out of control.

CRIDE currently targets Minecraft 1.21.1 and supports Fabric and NeoForge. It
requires CC:Tweaked and Architectury API, plus Fabric API on Fabric.

## Building

You will need JDK 21 and a recent Node.js/npm installation. The normal Gradle
build handles the whole project: it installs the npm workspace, generates
CC:Tweaked type definitions, builds the browser Lua tooling and frontend, then
packs everything into the Fabric and NeoForge jars.

```powershell
.\gradlew.bat build
```

Builds end up under `fabric/build/libs/` and `neoforge/build/libs/`.

### Web IDE

The two npm workspaces live in `web/`. For frontend development, install the
workspace and start Vite:

```powershell
npm install
npm run web:dev
```

Useful checks are `npm run web:test` and `npm run web:typecheck`.

### LuaLS and Wasmoon

CRIDE runs LuaLS inside a Web Worker rather than as a native program. The
`web/luals-wasm` package bundles the LuaLS Lua sources, adapts its filesystem
and process assumptions for the browser, and runs them with Wasmoon. Our
Wasmoon build also includes `lpeglabel`, a native module required by LuaLS.

Rebuild and deploy those browser assets with:

```powershell
npm run luals:build
npm run luals:smoke
```

The generated Wasmoon JavaScript and matching `glue.wasm` are checked in, so a
normal build does not need Docker or Emscripten. Rebuilding Wasmoon itself is
only necessary when updating the fork; the steps are documented in
`web/luals-wasm/docs/UPSTREAM-UPDATES.md`.

LuaLS and Wasmoon are vendored because neither upstream project ships the exact
browser runtime CRIDE needs. Pinning their source and the matching WASM runtime
keeps builds reproducible, makes our compatibility changes reviewable, and
avoids quietly breaking the editor when an upstream release changes internals.

## License

CRIDE's own code is MIT licensed. The distributed jars also include third-party
pieces under their own licenses, including CC:Tweaked-derived type assets under
CCPL/MPL, LuaLS/Wasmoon under MIT, and Geist fonts under OFL. See
`THIRD_PARTY_NOTICES.md` for the exact breakdown.
