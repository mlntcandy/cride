import type { JsonRpcMessage } from './index.js'
import type {
  RuntimeInitOptions,
  WorkerCommand,
  WorkerCommandEnvelope,
  WorkerEvent,
} from './worker-protocol.js'

export class LuaLsWorkerClient {
  private nextCommandId = 1
  private readonly commands = new Map<number, {
    resolve(value: unknown): void
    reject(error: Error): void
  }>()
  private readonly lspResponses = new Map<string | number, {
    resolve(message: JsonRpcMessage): void
    reject(error: Error): void
  }>()
  private readonly listeners = new Set<(message: JsonRpcMessage) => void>()

  constructor(private readonly worker: Worker) {
    worker.addEventListener('message', (event: MessageEvent<WorkerEvent>) => this.onEvent(event.data))
    worker.addEventListener('error', (event) => this.failAll(new Error(event.message)))
  }

  init(options: RuntimeInitOptions): Promise<unknown> {
    return this.command({ command: 'init', options })
  }

  async send(message: JsonRpcMessage): Promise<void> {
    await this.command({ command: 'lsp', message })
  }

  request(message: JsonRpcMessage & { id: string | number }): Promise<JsonRpcMessage> {
    const key = message.id
    if (this.lspResponses.has(key)) return Promise.reject(new Error(`Duplicate LSP id: ${key}`))
    const response = new Promise<JsonRpcMessage>((resolve, reject) => {
      this.lspResponses.set(key, { resolve, reject })
    })
    void this.send(message).catch((error) => {
      this.lspResponses.get(key)?.reject(error)
      this.lspResponses.delete(key)
    })
    return response
  }

  async updateFile(path: string, content: string): Promise<void> {
    await this.command({ command: 'updateFile', path, content })
  }

  async removeFile(path: string): Promise<void> {
    await this.command({ command: 'removeFile', path })
  }

  status(): Promise<unknown> {
    return this.command({ command: 'status' })
  }

  onMessage(listener: (message: JsonRpcMessage) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  async close(): Promise<void> {
    await this.command({ command: 'close' })
    this.worker.terminate()
  }

  private command(payload: WorkerCommand): Promise<any> {
    const requestId = this.nextCommandId++
    const envelope: WorkerCommandEnvelope = { kind: 'command', requestId, payload }
    const result = new Promise((resolve, reject) => this.commands.set(requestId, { resolve, reject }))
    this.worker.postMessage(envelope)
    return result
  }

  private onEvent(event: WorkerEvent): void {
    if (event.kind === 'result' || event.kind === 'error') {
      const pending = this.commands.get(event.requestId)
      if (!pending) return
      this.commands.delete(event.requestId)
      if (event.kind === 'result') pending.resolve(event.value)
      else pending.reject(Object.assign(new Error(event.message), { stack: event.stack }))
      return
    }
    if (event.kind === 'runtimeError') {
      this.failAll(Object.assign(new Error(event.message), { stack: event.stack }))
      return
    }

    const message = event.message
    if (message.id !== undefined && message.id !== null && !message.method) {
      const pending = this.lspResponses.get(message.id)
      if (pending) {
        this.lspResponses.delete(message.id)
        pending.resolve(message)
        return
      }
    }
    for (const listener of this.listeners) listener(message)
  }

  private failAll(error: Error): void {
    for (const pending of this.commands.values()) pending.reject(error)
    for (const pending of this.lspResponses.values()) pending.reject(error)
    this.commands.clear()
    this.lspResponses.clear()
  }
}
