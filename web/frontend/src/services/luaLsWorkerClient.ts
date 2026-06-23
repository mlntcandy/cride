export type JsonRpcMessage = {
  jsonrpc?: "2.0";
  id?: string | number | null;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
};

type WorkerCommand =
  | { command: "init"; options: { assetsUrl: string; wasmUrl: string } }
  | { command: "lsp"; message: JsonRpcMessage }
  | { command: "updateFile"; path: string; content: string }
  | { command: "removeFile"; path: string }
  | { command: "status" }
  | { command: "close" };

type WorkerEvent =
  | { kind: "result"; requestId: number; value: unknown }
  | { kind: "error"; requestId: number; message: string; stack?: string }
  | { kind: "lsp"; message: JsonRpcMessage }
  | { kind: "runtimeError"; message: string; stack?: string };

type ClientState = "ready" | "failed" | "closed";
type PendingCommand = {
  resolve(value: unknown): void;
  reject(error: Error): void;
  timer: number;
};
type PendingResponse = {
  resolve(message: JsonRpcMessage): void;
  reject(error: Error): void;
  timer: number;
};

const COMMAND_TIMEOUT_MS = 15_000;
const RESPONSE_TIMEOUT_MS = 15_000;

export class LuaLsWorkerClient {
  private nextCommandId = 1;
  private commands = new Map<number, PendingCommand>();
  private responses = new Map<string | number, PendingResponse>();
  private listeners = new Set<(message: JsonRpcMessage) => void>();
  private state: ClientState = "ready";
  private readonly handleMessage = (event: MessageEvent<WorkerEvent>) => this.onEvent(event.data);
  private readonly handleError = (event: ErrorEvent) => this.fail(new Error(event.message));
  private readonly handleMessageError = () => this.fail(new Error("LuaLS worker sent an unreadable message."));

  constructor(private worker: Worker) {
    worker.addEventListener("message", this.handleMessage);
    worker.addEventListener("error", this.handleError);
    worker.addEventListener("messageerror", this.handleMessageError);
  }

  init(): Promise<unknown> {
    return this.command({
      command: "init",
      options: { assetsUrl: "/luals/luals-assets.json.gz", wasmUrl: "/luals/glue.wasm" },
    });
  }

  send(message: JsonRpcMessage): Promise<unknown> {
    return this.command({ command: "lsp", message });
  }

  request(message: JsonRpcMessage & { id: string | number }): Promise<JsonRpcMessage> {
    if (this.state !== "ready") return Promise.reject(this.stateError());
    if (this.responses.has(message.id)) {
      return Promise.reject(new Error(`Duplicate LuaLS request id: ${message.id}`));
    }
    const response = new Promise<JsonRpcMessage>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.responses.delete(message.id);
        reject(new Error("LuaLS did not answer the request in time."));
      }, RESPONSE_TIMEOUT_MS);
      this.responses.set(message.id, { resolve, reject, timer });
    });
    void this.send(message).catch((error: unknown) => {
      const pending = this.responses.get(message.id);
      if (pending) {
        window.clearTimeout(pending.timer);
        pending.reject(asError(error));
      }
      this.responses.delete(message.id);
    });
    return response;
  }

  updateFile(path: string, content: string): Promise<unknown> {
    return this.command({ command: "updateFile", path, content });
  }

  removeFile(path: string): Promise<unknown> {
    return this.command({ command: "removeFile", path });
  }

  status(): Promise<unknown> {
    return this.command({ command: "status" });
  }

  onMessage(listener: (message: JsonRpcMessage) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async close(): Promise<void> {
    if (this.state === "closed") return;
    try {
      if (this.state === "ready") await this.command({ command: "close" });
    } finally {
      this.dispose();
    }
  }

  dispose(): void {
    if (this.state === "closed") return;
    this.state = "closed";
    this.failAll(new Error("LuaLS worker client is closed."));
    this.listeners.clear();
    this.worker.removeEventListener("message", this.handleMessage);
    this.worker.removeEventListener("error", this.handleError);
    this.worker.removeEventListener("messageerror", this.handleMessageError);
    this.worker.terminate();
  }

  private command(payload: WorkerCommand): Promise<unknown> {
    if (this.state !== "ready") return Promise.reject(this.stateError());
    const requestId = this.nextCommandId++;
    const result = new Promise<unknown>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.commands.delete(requestId);
        reject(new Error(`LuaLS command '${payload.command}' timed out.`));
      }, COMMAND_TIMEOUT_MS);
      this.commands.set(requestId, { resolve, reject, timer });
    });
    try {
      this.worker.postMessage({ kind: "command", requestId, payload });
    } catch (error) {
      const pending = this.commands.get(requestId);
      if (pending) window.clearTimeout(pending.timer);
      this.commands.delete(requestId);
      return Promise.reject(asError(error));
    }
    return result;
  }

  private onEvent(event: WorkerEvent) {
    if (event.kind === "result" || event.kind === "error") {
      const pending = this.commands.get(event.requestId);
      if (!pending) return;
      window.clearTimeout(pending.timer);
      this.commands.delete(event.requestId);
      if (event.kind === "result") pending.resolve(event.value);
      else pending.reject(Object.assign(new Error(event.message), { stack: event.stack }));
      return;
    }
    if (event.kind === "runtimeError") {
      this.fail(Object.assign(new Error(event.message), { stack: event.stack }));
      return;
    }

    const message = event.message;
    if (message.id != null && !message.method) {
      const pending = this.responses.get(message.id);
      if (pending) {
        window.clearTimeout(pending.timer);
        this.responses.delete(message.id);
        pending.resolve(message);
        return;
      }
    }
    this.listeners.forEach((listener) => listener(message));
  }

  private failAll(error: Error) {
    this.commands.forEach((pending) => {
      window.clearTimeout(pending.timer);
      pending.reject(error);
    });
    this.responses.forEach((pending) => {
      window.clearTimeout(pending.timer);
      pending.reject(error);
    });
    this.commands.clear();
    this.responses.clear();
  }

  private fail(error: Error) {
    if (this.state !== "ready") return;
    this.state = "failed";
    this.failAll(error);
  }

  private stateError() {
    return new Error(this.state === "failed" ? "LuaLS worker has failed." : "LuaLS worker client is closed.");
  }
}

function asError(value: unknown): Error {
  return value instanceof Error ? value : new Error(String(value));
}
