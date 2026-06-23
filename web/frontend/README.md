# CRIDE Frontend Bootstrap

Frontend-only bootstrap for a ComputerCraft-oriented web IDE.

## Included

- React + Vite + TypeScript shell
- Monaco editor pane (Lua-oriented)
- Lua REPL dialog for executing expressions and chunks on the selected computer
- Connect form and computer switcher
- File explorer + save/run/stop/reboot actions
- WebSocket transport to the CRIDE Minecraft mod

## Run

```bash
npm install
npm run web:dev
```

## Notes

- Run these commands from the repository root.
- `src/services/workspaceClient.ts` wraps the mod's WebSocket RPC contract.
- Lua tooling runs in a browser worker using the generated assets under `public/luals/`.
- Refresh those generated assets with `npm run luals:build`.
