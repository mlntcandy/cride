import type { JsonRpcMessage } from './index.js'
import { LuaLsWorkerClient } from './worker-client.js'

export async function runBrowserSmoke(baseUrl = new URL('.', location.href).href): Promise<unknown> {
  const client = new LuaLsWorkerClient(new Worker(new URL('luals-worker.js', baseUrl), { type: 'module' }))
  const dispose = client.onMessage((message) => {
    if (message.method && message.id !== undefined && message.id !== null) {
      void client.send(serverRequestResponse(message))
    }
  })

  try {
    const runtime = await client.init({
      assetsUrl: new URL('luals-assets.json.gz', baseUrl).href,
      wasmUrl: new URL('glue.wasm', baseUrl).href,
    })

    const initialized = await client.request({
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
    if (initialized.error) throw new Error(`initialize failed: ${JSON.stringify(initialized.error)}`)

    await client.send({ jsonrpc: '2.0', method: 'initialized', params: {} })
    let ready = false
    let hasClearNodeCache = false
    for (let attempt = 0; attempt < 400; attempt++) {
      const status = await client.status() as {
        clientReady?: boolean
        workspaceReady?: boolean
        hasClearNodeCache?: boolean
      }
      hasClearNodeCache = status.hasClearNodeCache === true
      if (status.clientReady && status.workspaceReady) {
        ready = true
        break
      }
      await delay(25)
    }
    if (!ready) throw new Error('LuaLS did not finish loading configuration and builtin metadata')
    if (!hasClearNodeCache) throw new Error('LuaLS VM node cache cleanup was not initialized')

    await client.send({
      jsonrpc: '2.0',
      method: 'textDocument/didOpen',
      params: {
        textDocument: {
          uri: 'file:///workspace/main.lua',
          languageId: 'lua',
          version: 1,
          text: 'local answer = 42\nprint(answer)\nreturn answer\n',
        },
      },
    })

    let hover: JsonRpcMessage | undefined
    for (let attempt = 0; attempt < 100; attempt++) {
      hover = await client.request({
        jsonrpc: '2.0',
        id: 100 + attempt,
        method: 'textDocument/hover',
        params: {
          textDocument: { uri: 'file:///workspace/main.lua' },
          position: { line: 2, character: 8 },
        },
      })
      const serialized = JSON.stringify(hover.result)
      if (!serialized.includes('Workspace loading')) break
      await delay(10)
    }
    if (!hover || !JSON.stringify(hover.result).includes('answer')) {
      throw new Error(`semantic hover failed: ${JSON.stringify(hover)}`)
    }

    const builtinHover = await client.request({
      jsonrpc: '2.0',
      id: 900,
      method: 'textDocument/hover',
      params: {
        textDocument: { uri: 'file:///workspace/main.lua' },
        position: { line: 1, character: 2 },
      },
    })
    if (!JSON.stringify(builtinHover.result).includes('print')) {
      throw new Error(`builtin metadata was not loaded: ${JSON.stringify(builtinHover)}`)
    }

    const emptyHover = await client.request({
      jsonrpc: '2.0',
      id: 1000,
      method: 'textDocument/hover',
      params: {
        textDocument: { uri: 'file:///workspace/main.lua' },
        position: { line: 20, character: 0 },
      },
    })
    if (emptyHover.error || emptyHover.result !== null) {
      throw new Error(`empty hover should return null: ${JSON.stringify(emptyHover)}`)
    }

    return {
      runtime,
      capabilities: (initialized.result as any)?.capabilities,
      hover: hover.result,
      status: await client.status(),
    }
  } finally {
    dispose()
    await client.close()
  }
}

function serverRequestResponse(message: JsonRpcMessage): JsonRpcMessage {
  let result: unknown = null
  if (message.method === 'workspace/configuration') {
    const items = (message.params as { items?: Array<{ section?: string }> } | undefined)?.items ?? []
    result = items.map((item) => {
      switch (item.section) {
        case 'Lua':
        case 'files.associations':
        case 'files.exclude':
          return {}
        case 'editor.semanticHighlighting.enabled':
          return true
        case 'editor.acceptSuggestionOnEnter':
          return 'on'
        default:
          return null
      }
    })
  } else if (message.method === 'workspace/workspaceFolders') {
    result = [{ uri: 'file:///workspace', name: 'workspace' }]
  }
  return { jsonrpc: '2.0', id: message.id, result }
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}
