import type { JsonRpcMessage } from './index.js'

export interface RuntimeInitOptions {
  assetsUrl: string
  wasmUrl: string
  pollIntervalMs?: number
}

export type WorkerCommand =
  | { command: 'init'; options: RuntimeInitOptions }
  | { command: 'lsp'; message: JsonRpcMessage }
  | { command: 'updateFile'; path: string; content: string }
  | { command: 'removeFile'; path: string }
  | { command: 'status' }
  | { command: 'close' }

export interface WorkerCommandEnvelope {
  kind: 'command'
  requestId: number
  payload: WorkerCommand
}

export type WorkerEvent =
  | { kind: 'result'; requestId: number; value: unknown }
  | { kind: 'error'; requestId: number; message: string; stack?: string }
  | { kind: 'lsp'; message: JsonRpcMessage }
  | { kind: 'runtimeError'; message: string; stack?: string }
