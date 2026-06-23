import { readFile, readdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LuaLsWasmoon, type JsonRpcMessage, type LuaLsAssets } from './index.js'
import { patchLuaLsAsset } from './luals-patches.js'

const here = resolve(fileURLToPath(new URL('.', import.meta.url)), '..')
const repository = resolve(here, 'vendor/lua-language-server')
const source = resolve(here, 'src')
const customWasm = resolve(here, 'vendor/wasmoon/build/glue.wasm')

const assets: LuaLsAssets = {}
for (const directory of ['script', 'meta', 'locale']) {
  await collect(join(repository, directory), `/luals/${directory}`, assets)
}
assets['/port/bee-shims.lua'] = await readFile(join(source, 'bee-shims.lua'), 'utf8')
assets['/port/bootstrap.lua'] = await readFile(join(source, 'bootstrap.lua'), 'utf8')
assets['/workspace/main.lua'] = 'local answer = 42\nreturn answer\n'

const hasCustomRuntime = existsSync(customWasm)
const server = await LuaLsWasmoon.create(assets, hasCustomRuntime ? {
  wasmUri: customWasm,
  registerLpegLabel: true,
} : {})
try {
  const version = await server.runtimeVersion()
  console.log(`Wasmoon runtime: ${version}`)
  let reachedStockRuntimeBoundary = false
  try {
    await server.start(
      String(assets['/port/bee-shims.lua']),
      String(assets['/port/bootstrap.lua']),
    )
  } catch (error) {
    if (error instanceof Error && error.message.includes("module 'lpeglabel' not found")) {
      console.log('Reached expected stock-runtime boundary: lpeglabel is not linked')
      reachedStockRuntimeBoundary = true
    } else {
      throw error
    }
  }
  if (!reachedStockRuntimeBoundary) {
    const responses = await server.handle({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        processId: null,
        rootUri: 'file:///workspace',
        capabilities: {},
        workspaceFolders: [{ uri: 'file:///workspace', name: 'workspace' }],
      },
    })
    assertResponse(responses, 1, 'initialize')
    console.log('Initialize smoke test passed')

    await settleClientRequests(server, await server.handle({
      jsonrpc: '2.0',
      method: 'initialized',
      params: {},
    }))

    await settleClientRequests(server, await server.handle({
      jsonrpc: '2.0',
      method: 'textDocument/didOpen',
      params: {
        textDocument: {
          uri: 'file:///workspace/main.lua',
          languageId: 'lua',
          version: 1,
          text: 'local answer = 42\nreturn answer\n',
        },
      },
    }))

    const hoverResponse = await waitForSemanticHover(server)
    if (!JSON.stringify(hoverResponse.result).includes('answer')) {
      throw new Error(`hover did not describe answer: ${JSON.stringify(hoverResponse.result)}`)
    }
    console.log('Semantic hover smoke test passed')

    const definition = await requestUntilResponse(server, 3, 'textDocument/definition', {
      textDocument: { uri: 'file:///workspace/main.lua' },
      position: { line: 1, character: 8 },
    })
    if (!JSON.stringify(definition.result).includes('main.lua')) {
      throw new Error(`definition failed: ${JSON.stringify(definition.result)}`)
    }

    const semanticTokens = await requestUntilResponse(server, 4, 'textDocument/semanticTokens/full', {
      textDocument: { uri: 'file:///workspace/main.lua' },
    })
    if (!Array.isArray((semanticTokens.result as any)?.data) || (semanticTokens.result as any).data.length === 0) {
      throw new Error(`semantic tokens failed: ${JSON.stringify(semanticTokens.result)}`)
    }

    await server.handle({
      jsonrpc: '2.0',
      method: 'textDocument/didOpen',
      params: {
        textDocument: {
          uri: 'file:///workspace/completion.lua',
          languageId: 'lua',
          version: 1,
          text: 'local answer = 42\nans',
        },
      },
    })
    const completion = await requestUntilResponse(server, 5, 'textDocument/completion', {
      textDocument: { uri: 'file:///workspace/completion.lua' },
      position: { line: 1, character: 3 },
    })
    if (!JSON.stringify(completion.result).includes('answer')) {
      throw new Error(`completion failed: ${JSON.stringify(completion.result)}`)
    }

    const references = await requestUntilResponse(server, 6, 'textDocument/references', {
      textDocument: { uri: 'file:///workspace/main.lua' },
      position: { line: 1, character: 8 },
      context: { includeDeclaration: true },
    })
    if (!Array.isArray(references.result) || references.result.length < 2) {
      throw new Error(`references failed: ${JSON.stringify(references.result)}`)
    }

    const rename = await requestUntilResponse(server, 7, 'textDocument/rename', {
      textDocument: { uri: 'file:///workspace/main.lua' },
      position: { line: 1, character: 8 },
      newName: 'renamedAnswer',
    })
    if (!JSON.stringify(rename.result).includes('renamedAnswer')) {
      throw new Error(`rename failed: ${JSON.stringify(rename.result)}`)
    }

    const diagnosticMessages = await server.handle({
      jsonrpc: '2.0',
      method: 'textDocument/didOpen',
      params: {
        textDocument: {
          uri: 'file:///workspace/broken.lua',
          languageId: 'lua',
          version: 1,
          text: 'local =',
        },
      },
    })
    const diagnostics = await waitForNotification(
      server,
      diagnosticMessages,
      'textDocument/publishDiagnostics',
      (message) => JSON.stringify(message.params).includes('broken.lua'),
    )
    if (!(diagnostics.params as any)?.diagnostics?.length) {
      throw new Error(`diagnostics were empty: ${JSON.stringify(diagnostics.params)}`)
    }
    console.log('Definition, completion, tokens, references, rename, and diagnostics passed')

    const finalStatus = await server.status()
    if (finalStatus.methodQueue !== 0) {
      throw new Error(`message queue did not drain: ${JSON.stringify(finalStatus)}`)
    }
  }
} finally {
  server.close()
}

async function waitForNotification(
  server: LuaLsWasmoon,
  initial: JsonRpcMessage[],
  method: string,
  predicate: (message: JsonRpcMessage) => boolean,
): Promise<JsonRpcMessage> {
  const messages = [...initial]
  for (let attempt = 0; attempt < 200; attempt++) {
    const found = messages.find((message) => message.method === method && predicate(message))
    if (found) return found
    await new Promise((resolve) => setTimeout(resolve, 5))
    messages.push(...await server.poll())
  }
  throw new Error(`notification did not arrive: ${method}`)
}

async function requestUntilResponse(
  server: LuaLsWasmoon,
  id: number,
  method: string,
  params: unknown,
): Promise<JsonRpcMessage> {
  const messages = await collectUntilResponse(server, await server.handle({
    jsonrpc: '2.0',
    id,
    method,
    params,
  }), id)
  return assertResponse(messages, id, method)
}

async function settleClientRequests(server: LuaLsWasmoon, initial: JsonRpcMessage[]) {
  const queue = [...initial]
  let idlePolls = 0
  while (queue.length > 0 || idlePolls < 5) {
    if (queue.length === 0) {
      await new Promise((resolve) => setTimeout(resolve, 1))
      const pending = await server.poll()
      if (pending.length === 0) idlePolls++
      else {
        queue.push(...pending)
        idlePolls = 0
      }
      continue
    }
    const message = queue.shift()!
    if (message.id === undefined || !message.method) continue
    let result: unknown = null
    if (message.method === 'workspace/configuration') {
      const items = (message.params as { items?: unknown[] } | undefined)?.items ?? []
      result = items.map(() => null)
    } else if (message.method === 'workspace/workspaceFolders') {
      result = [{ uri: 'file:///workspace', name: 'workspace' }]
    }
    queue.push(...await server.handle({ jsonrpc: '2.0', id: message.id, result }))
  }
}

async function waitForSemanticHover(server: LuaLsWasmoon): Promise<JsonRpcMessage> {
  for (let attempt = 0; attempt < 100; attempt++) {
    await settleClientRequests(server, await server.poll())
    const id = 100 + attempt
    const messages = await collectUntilResponse(server, await server.handle({
      jsonrpc: '2.0',
      id,
      method: 'textDocument/hover',
      params: {
        textDocument: { uri: 'file:///workspace/main.lua' },
        position: { line: 1, character: 8 },
      },
    }), id)
    const response = assertResponse(messages, id, 'hover')
    if (!JSON.stringify(response.result).includes('Workspace loading')) return response
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error('workspace did not become ready for semantic hover')
}

async function collectUntilResponse(
  server: LuaLsWasmoon,
  initial: JsonRpcMessage[],
  id: number,
): Promise<JsonRpcMessage[]> {
  const messages = [...initial]
  for (let attempt = 0; attempt < 100 && !messages.some((message) => message.id === id); attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 1))
    messages.push(...await server.poll())
  }
  if (!messages.some((message) => message.id === id)) {
    console.log('Messages while waiting for response:', JSON.stringify(messages))
    console.log('LuaLS status:', JSON.stringify(await server.status()))
  }
  return messages
}

function assertResponse(messages: JsonRpcMessage[], id: number, operation: string): JsonRpcMessage {
  const response = messages.find((message) => message.id === id && !message.method)
  if (!response) throw new Error(`${operation} returned no response`)
  if (response.error) throw new Error(`${operation} failed: ${JSON.stringify(response.error)}`)
  return response
}

async function collect(directory: string, virtualDirectory: string, output: LuaLsAssets) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const diskPath = join(directory, entry.name)
    const virtualPath = `${virtualDirectory}/${entry.name}`
    if (entry.isDirectory()) {
      await collect(diskPath, virtualPath, output)
    } else if (entry.isFile() && (entry.name.endsWith('.lua') || entry.name.endsWith('.json'))) {
      output[virtualPath] = patchLuaLsAsset(virtualPath, await readFile(diskPath))
    }
  }
}
