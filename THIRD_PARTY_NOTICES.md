# Third-party notices

CRIDE's original source code is licensed under the MIT License. Distributed
builds also include third-party code and assets under their own licenses.

The mod jar is therefore not MIT-only. Treat it as a multi-license artifact:
CRIDE-authored code is MIT, while bundled third-party components remain under
the licenses listed here.

## Bundled in the mod jar

| Component | Used for | License |
| --- | --- | --- |
| CC:Tweaked-derived API/type assets | Lua autocomplete, docs, and diagnostics for CC:Tweaked programs | ComputerCraft Public License and Mozilla Public License 2.0, following the source material |
| LuaLS (`lua-language-server`) | Lua language analysis running in the browser worker | MIT |
| Wasmoon | Lua VM compiled to WebAssembly for the browser worker | MIT |
| Lua | Runtime embedded through Wasmoon/WebAssembly | MIT |
| LPegLabel | Lua parser dependency used by LuaLS | MIT |
| Monaco Editor and bundled web dependencies | Browser editor UI | MIT and other permissive notices shipped by Monaco |
| React and frontend libraries | Browser editor UI | MIT |
| Geist fonts | Browser editor fonts | SIL Open Font License 1.1 |

The generated CC:Tweaked API/type bundle is built from the configured
`cc.tweaked:cc-tweaked-1.21.1-fabric` sources during the Gradle build. Source is
available through that dependency and the upstream CC:Tweaked repository:
https://github.com/cc-tweaked/CC-Tweaked

## License texts included in this repository

License texts are kept in `LICENSES/` and are also packaged into the jar under
`META-INF/licenses/cride/`.

- `LICENSE` - CRIDE's MIT license.
- `LICENSES/LicenseRef-CCPL.txt` - ComputerCraft Public License.
- `LICENSES/MPL-2.0.txt` - Mozilla Public License 2.0.
- `LICENSES/lua-language-server-MIT.txt` - LuaLS.
- `LICENSES/wasmoon-MIT.txt` - Wasmoon.
- `LICENSES/lua-MIT.txt` - Lua.
- `LICENSES/lpeglabel-MIT.txt` - LPegLabel.
- `LICENSES/geist-OFL-1.1.txt` - Geist fonts.

When the npm workspace has been installed, the build also packages Monaco's
`ThirdPartyNotices.txt` from `node_modules/monaco-editor`.
