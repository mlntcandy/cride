import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, resolve } from 'node:path'
import { Worker as NodeWorker } from 'node:worker_threads'
import { LuaLsWorkerClient } from '../dist/worker-client.js'

const project = resolve(import.meta.dirname, '..')
const browserBuild = resolve(project, 'build/browser')
const port = 4174
const http = createServer(async (request, response) => {
  try {
    const pathname = new URL(request.url, `http://127.0.0.1:${port}`).pathname
    const file = resolve(browserBuild, `.${pathname}`)
    if (!file.startsWith(browserBuild)) throw new Error('invalid path')
    const info = await stat(file)
    if (!info.isFile()) throw new Error('not a file')
    response.setHeader('Content-Type', contentType(file))
    response.setHeader('Content-Length', info.size)
    createReadStream(file).pipe(response)
  } catch {
    response.statusCode = 404
    response.end('Not found')
  }
})
await new Promise((resolveReady) => http.listen(port, '127.0.0.1', resolveReady))

const worker = new NodeWorker(new URL('./node-worker-adapter.mjs', import.meta.url), { type: 'module' })
const workerLike = {
  postMessage: (message) => worker.postMessage(message),
  terminate: () => void worker.terminate(),
  addEventListener(type, listener) {
    if (type === 'message') worker.on('message', (data) => listener({ data }))
    else if (type === 'error') worker.on('error', listener)
  },
}
const client = new LuaLsWorkerClient(workerLike)
const diagnostics = new Map()
client.onMessage((message) => {
  if (message.method === 'textDocument/publishDiagnostics') {
    diagnostics.set(message.params?.uri, Object.values(message.params?.diagnostics ?? {}))
  }
  if (message.method && message.id !== undefined && message.id !== null) {
    const result = message.method === 'workspace/configuration'
      ? (message.params?.items ?? []).map((item) => item.section === 'Lua' ? luaConfiguration() : null)
      : null
    void client.send({ jsonrpc: '2.0', id: message.id, result })
  }
})

try {
  const runtime = await client.init({
    assetsUrl: `http://127.0.0.1:${port}/luals-assets.json.gz`,
    wasmUrl: resolve(browserBuild, 'glue.wasm'),
  })
  const initialize = await client.request({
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
  const capabilities = initialize.result?.capabilities
  if (!capabilities?.hoverProvider) throw new Error('initialize did not advertise hover')
  if (capabilities.documentFormattingProvider) throw new Error('unsupported formatting was advertised')

  await client.send({ jsonrpc: '2.0', method: 'initialized', params: {} })
  await client.send({
    jsonrpc: '2.0',
    method: 'textDocument/didOpen',
    params: {
      textDocument: {
        uri: 'file:///workspace/main.lua',
        languageId: 'lua',
        version: 1,
        text: 'local answer = 42\nlocal handle = fs.open("test.txt", "r")\nfs.\nlocal present = peripheral.isPresent("left")\nperi\nperipheral.call("left", "getItemDetail", 1)\nlocal wrapped = peripheral.wrap("left")\nperipheral.\nos.shutdown()\nsle\nsleep(0)\ndisk.\nlocal diskPresent = disk.isPresent("left")\nlocal white = colors.white\nreturn answer\n',
      },
    },
  })

  let hover
  for (let attempt = 0; attempt < 100; attempt++) {
    hover = await client.request({
      jsonrpc: '2.0',
      id: 100 + attempt,
      method: 'textDocument/hover',
      params: {
        textDocument: { uri: 'file:///workspace/main.lua' },
        position: { line: 14, character: 8 },
      },
    })
    if (!JSON.stringify(hover.result ?? null).includes('Workspace loading')) break
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 10))
  }
  if (!JSON.stringify(hover?.result ?? null).includes('answer')) throw new Error('semantic hover failed')

  const ccHover = await client.request({
    jsonrpc: '2.0',
    id: 250,
    method: 'textDocument/hover',
    params: {
      textDocument: { uri: 'file:///workspace/main.lua' },
      position: { line: 1, character: 20 },
    },
  })
  if (!JSON.stringify(ccHover.result).includes('open')) throw new Error(`CC:Tweaked hover failed: ${JSON.stringify(ccHover.result)}`)

  const peripheralHover = await client.request({
    jsonrpc: '2.0',
    id: 252,
    method: 'textDocument/hover',
    params: {
      textDocument: { uri: 'file:///workspace/main.lua' },
      position: { line: 3, character: 28 },
    },
  })
  if (!JSON.stringify(peripheralHover.result).includes('isPresent')) {
    throw new Error(`CC:Tweaked peripheral method is untyped: ${JSON.stringify(peripheralHover.result)}`)
  }
  const peripheralGlobalHover = await client.request({
    jsonrpc: '2.0', id: 258, method: 'textDocument/hover',
    params: { textDocument: { uri: 'file:///workspace/main.lua' }, position: { line: 3, character: 18 } },
  })
  if (JSON.stringify(peripheralGlobalHover.result).includes('peripheral: unknown')) {
    throw new Error(`CC:Tweaked peripheral global is untyped: ${JSON.stringify(peripheralGlobalHover.result)}`)
  }
  const peripheralCallHover = await client.request({
    jsonrpc: '2.0', id: 254, method: 'textDocument/hover',
    params: { textDocument: { uri: 'file:///workspace/main.lua' }, position: { line: 5, character: 13 } },
  })
  if (JSON.stringify(peripheralCallHover.result).includes('peripheral.call: unknown')) {
    throw new Error(`CC:Tweaked peripheral.call is untyped: ${JSON.stringify(peripheralCallHover.result)}`)
  }
  const peripheralWrapHover = await client.request({
    jsonrpc: '2.0', id: 257, method: 'textDocument/hover',
    params: { textDocument: { uri: 'file:///workspace/main.lua' }, position: { line: 6, character: 29 } },
  })
  if (!JSON.stringify(peripheralWrapHover.result).includes('table')) {
    throw new Error(`CC:Tweaked peripheral.wrap is untyped: ${JSON.stringify(peripheralWrapHover.result)}`)
  }
  const missingDefinition = await client.request({
    jsonrpc: '2.0', id: 253, method: 'textDocument/definition',
    params: { textDocument: { uri: 'file:///workspace/main.lua' }, position: { line: 3, character: 18 } },
  })
  if (typeof missingDefinition.result === 'number') throw new Error('LuaLS JSON null leaked to JS as a userdata pointer')

  const completion = await client.request({
    jsonrpc: '2.0',
    id: 251,
    method: 'textDocument/completion',
    params: {
      textDocument: { uri: 'file:///workspace/main.lua' },
      position: { line: 2, character: 3 },
    },
  })
  if (!JSON.stringify(completion.result).includes('open')) throw new Error('CC:Tweaked completion did not include fs.open')
  const globalCompletion = await client.request({
    jsonrpc: '2.0', id: 255, method: 'textDocument/completion',
    params: { textDocument: { uri: 'file:///workspace/main.lua' }, position: { line: 4, character: 4 }, context: { triggerKind: 1 } },
  })
  if (!JSON.stringify(globalCompletion.result).includes('peripheral')) {
    throw new Error(`CC:Tweaked global completion did not include peripheral: ${JSON.stringify(globalCompletion.result)}`)
  }
  const peripheralCompletion = await client.request({
    jsonrpc: '2.0', id: 256, method: 'textDocument/completion',
    params: { textDocument: { uri: 'file:///workspace/main.lua' }, position: { line: 7, character: 11 }, context: { triggerKind: 2, triggerCharacter: '.' } },
  })
  const peripheralCompletionText = JSON.stringify(peripheralCompletion.result)
  if (!peripheralCompletionText.includes('call') || !peripheralCompletionText.includes('isPresent')) {
    throw new Error(`CC:Tweaked peripheral member completion is incomplete: ${peripheralCompletionText}`)
  }
  const sleepCompletion = await client.request({
    jsonrpc: '2.0', id: 259, method: 'textDocument/completion',
    params: { textDocument: { uri: 'file:///workspace/main.lua' }, position: { line: 9, character: 3 }, context: { triggerKind: 1 } },
  })
  if (!JSON.stringify(sleepCompletion.result).includes('sleep')) throw new Error('BIOS global completion did not include sleep')
  const sleepHover = await client.request({
    jsonrpc: '2.0', id: 260, method: 'textDocument/hover',
    params: { textDocument: { uri: 'file:///workspace/main.lua' }, position: { line: 10, character: 2 } },
  })
  if (!JSON.stringify(sleepHover.result).includes('number')) throw new Error(`BIOS global sleep is untyped: ${JSON.stringify(sleepHover.result)}`)
  const diskCompletion = await client.request({
    jsonrpc: '2.0', id: 261, method: 'textDocument/completion',
    params: { textDocument: { uri: 'file:///workspace/main.lua' }, position: { line: 11, character: 5 }, context: { triggerKind: 2, triggerCharacter: '.' } },
  })
  if (!JSON.stringify(diskCompletion.result).includes('isPresent')) throw new Error('Lua API completion did not include disk.isPresent')
  const diskHover = await client.request({
    jsonrpc: '2.0', id: 262, method: 'textDocument/hover',
    params: { textDocument: { uri: 'file:///workspace/main.lua' }, position: { line: 12, character: 29 } },
  })
  if (!JSON.stringify(diskHover.result).includes('boolean')) throw new Error(`Lua API disk.isPresent is untyped: ${JSON.stringify(diskHover.result)}`)
  const colorHover = await client.request({
    jsonrpc: '2.0', id: 263, method: 'textDocument/hover',
    params: { textDocument: { uri: 'file:///workspace/main.lua' }, position: { line: 13, character: 23 } },
  })
  if (!JSON.stringify(colorHover.result).includes('number')) throw new Error(`Lua API colors.white is untyped: ${JSON.stringify(colorHover.result)}`)
  await new Promise((resolveDelay) => setTimeout(resolveDelay, 100))
  const undefinedGlobals = [...diagnostics.values()].flat().filter((diagnostic) => diagnostic.code === 'undefined-global')
  if (undefinedGlobals.length) throw new Error(`CC:Tweaked globals produced diagnostics: ${JSON.stringify(undefinedGlobals)}`)
  const generatedErrors = (diagnostics.get('file:///workspace/cc-tweaked-meta.lua') ?? [])
    .filter((diagnostic) => diagnostic.severity === 1)
  if (generatedErrors.length) throw new Error(`Generated CC:Tweaked declarations contain errors: ${JSON.stringify(generatedErrors)}`)
  console.log('Bundled worker smoke test passed', runtime)
} finally {
  await client.close().catch(() => {})
  await new Promise((resolveClose) => http.close(resolveClose))
}

function luaConfiguration() {
  return {
    runtime: { version: 'Lua 5.2', builtin: { os: 'disable' } },
    workspace: {
      library: ['/libraries/cc-tweaked'],
      checkThirdParty: false,
    },
  }
}

function contentType(file) {
  switch (extname(file)) {
    case '.wasm': return 'application/wasm'
    case '.gz': return 'application/gzip'
    case '.js': return 'text/javascript'
    default: return 'application/octet-stream'
  }
}
