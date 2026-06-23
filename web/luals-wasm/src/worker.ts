import { fetchLuaLsAssets } from './assets.js'
import { LuaLsWasmoon, type JsonRpcMessage } from './index.js'
import type { WorkerCommand, WorkerCommandEnvelope, WorkerEvent } from './worker-protocol.js'

const scope = globalThis as unknown as {
  postMessage(message: WorkerEvent): void
  onmessage: ((event: MessageEvent<WorkerCommandEnvelope>) => void) | null
}

let server: LuaLsWasmoon | undefined
let workspacePrelude: string | undefined
let pollTimer: ReturnType<typeof setInterval> | undefined
let operation = Promise.resolve()

scope.onmessage = ({ data }) => {
  if (data?.kind !== 'command') return
  operation = operation
    .then(() => execute(data.payload))
    .then((value) => scope.postMessage({ kind: 'result', requestId: data.requestId, value }))
    .catch((error: unknown) => {
      const normalized = normalizeError(error)
      scope.postMessage({ kind: 'error', requestId: data.requestId, ...normalized })
    })
}

async function execute(command: WorkerCommand): Promise<unknown> {
  switch (command.command) {
    case 'init': {
      if (server) throw new Error('LuaLS worker is already initialized')
      const bundle = await fetchLuaLsAssets(command.options.assetsUrl)
      workspacePrelude = bundle.assets['/workspace/cc-tweaked-meta.lua'] as string | undefined
      server = await LuaLsWasmoon.create(bundle.assets, {
        wasmUri: command.options.wasmUrl,
      })
      await server.start(bundle.beeShims, bundle.bootstrap)
      startPolling(command.options.pollIntervalMs ?? 10)
      return {
        runtimeVersion: await server.runtimeVersion(),
        upstream: bundle.upstream,
      }
    }
    case 'lsp': {
      const currentServer = requireServer()
      emitLsp(await currentServer.handle(command.message))
      if (command.message.method === 'initialized' && workspacePrelude) {
        emitLsp(await currentServer.updateFile('/workspace/cc-tweaked-meta.lua', workspacePrelude))
        emitLsp(await currentServer.handle({
          jsonrpc: '2.0',
          method: 'textDocument/didOpen',
          params: {
            textDocument: {
              uri: 'file:///workspace/cc-tweaked-meta.lua',
              languageId: 'lua',
              version: 1,
              text: workspacePrelude,
            },
          },
        }))
      }
      return null
    }
    case 'updateFile':
      emitLsp(await requireServer().updateFile(command.path, command.content))
      return null
    case 'removeFile':
      emitLsp(await requireServer().removeFile(command.path))
      return null
    case 'status':
      return requireServer().status()
    case 'close':
      stopPolling()
      server?.close()
      server = undefined
      workspacePrelude = undefined
      return null
  }
}

function startPolling(interval: number): void {
  stopPolling()
  pollTimer = setInterval(() => {
    operation = operation
      .then(async () => emitLsp(await requireServer().poll()))
      .catch((error: unknown) => {
        const normalized = normalizeError(error)
        scope.postMessage({ kind: 'runtimeError', ...normalized })
        stopPolling()
      })
  }, interval)
}

function stopPolling(): void {
  if (pollTimer !== undefined) clearInterval(pollTimer)
  pollTimer = undefined
}

function emitLsp(messages: JsonRpcMessage[]): void {
  for (const message of messages) scope.postMessage({ kind: 'lsp', message })
}

function requireServer(): LuaLsWasmoon {
  if (!server) throw new Error('LuaLS worker is not initialized')
  return server
}

function normalizeError(error: unknown): { message: string; stack?: string } {
  if (error instanceof Error) return { message: error.message, stack: error.stack }
  return { message: String(error) }
}
