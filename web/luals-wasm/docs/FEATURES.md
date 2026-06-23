# Feature status

Status is based on automated tests against LuaLS commit
`f3b91ad4bea8825e52f1ac6849268fad45849c67`.

| Area | Status | Evidence / limitation |
| --- | --- | --- |
| Initialize and capabilities | Tested | Direct runtime and bundled-worker smoke tests. Unsupported formatting providers are filtered. |
| Open documents | Tested | `textDocument/didOpen` feeds in-memory text into LuaLS. |
| Parsing and built-in metadata | Tested | Workspace reaches semantic readiness with 11 built-in metadata units. |
| Hover | Tested | Semantic hover resolves a local variable. |
| Definition | Tested | Local-variable definition resolves into the open document. |
| Completion | Tested | Local identifier completion returns the declared variable. |
| Semantic tokens | Tested | Full-document token request returns non-empty encoded data. |
| Workspace file create/change/delete | Partially tested | Host methods and explicit file events are implemented; broader multi-file tests remain. |
| Diagnostics | Tested | A syntax error produces a non-empty `publishDiagnostics` notification. |
| References and rename | Tested | Local declaration/use references and workspace edit generation are asserted. |
| Symbols and inlay hints | Expected, not yet asserted | Providers load but have no regression tests yet. |
| Formatting / on-type formatting | Unsupported | Requires native `code_format`; capabilities are removed. |
| Native file watching | Replaced | IDE must send file updates or watched-file notifications. |
| Runtime plugins / executable Lua config | Security review required | Do not enable for untrusted workspaces. |
| CLI, sockets, subprocesses | Unsupported | Outside browser LSP scope. |
