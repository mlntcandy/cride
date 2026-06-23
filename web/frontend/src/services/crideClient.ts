type PendingRequest = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: number;
};

type RpcResponse = {
  id: string;
  ok: boolean;
  result?: unknown;
  error?: string;
};

export type CrideServerEvent =
  | { type: "event"; event: "client.paused"; data: { paused: boolean } }
  | {
      type: "event";
      event: "filesystem.changed";
      data: { computerId: string; revision: number; operation: string; path: string };
    };

export type CrideConnectionState = "connecting" | "connected" | "disconnected";

export class CrideClient {
  private socket: WebSocket | null = null;
  private pending = new Map<string, PendingRequest>();
  private nextRequestId = 1;
  private state: CrideConnectionState = "disconnected";
  private listeners = new Set<(state: CrideConnectionState) => void>();
  private eventListeners = new Set<(event: CrideServerEvent) => void>();
  private eventsReady = false;
  private queuedEvents: CrideServerEvent[] = [];

  async connect(): Promise<void> {
    this.close();
    this.eventsReady = false;
    this.queuedEvents = [];
    this.setState("connecting");
    const socket = new WebSocket(webSocketUrl());
    this.socket = socket;
    socket.onmessage = (event) => this.receive(String(event.data));
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const finishFailure = (error: Error) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (this.socket === socket) this.socket = null;
        socket.onopen = null;
        socket.onerror = null;
        if (socket.readyState <= WebSocket.OPEN) socket.close();
        this.failPending(error);
        this.setState("disconnected");
        reject(error);
      };
      const timer = window.setTimeout(
        () => finishFailure(new Error("Could not reach the CRIDE Minecraft mod.")),
        5_000,
      );
      socket.onopen = () => {
        if (settled || this.socket !== socket) return;
        settled = true;
        window.clearTimeout(timer);
        resolve();
      };
      socket.onerror = () => finishFailure(
        new Error("Could not reach the CRIDE Minecraft mod at 127.0.0.1:6174."),
      );
      socket.onclose = (event) => {
        if (!settled) {
          finishFailure(new Error(closeMessage(event, "The Minecraft connection closed while connecting.")));
          return;
        }
        if (this.socket !== socket) return;
        this.socket = null;
        this.failPending(new Error(closeMessage(event, "The Minecraft connection closed.")));
        this.setState("disconnected");
      };
    });
    if (this.socket !== socket || socket.readyState !== WebSocket.OPEN) {
      throw new Error("The Minecraft connection closed while connecting.");
    }
    this.setState("connected");
    void this.request<{ paused: boolean }>("events.subscribe").then(({ paused }) => {
      if (this.socket !== socket) return;
      this.emitEvent({ type: "event", event: "client.paused", data: { paused } });
      this.eventsReady = true;
      for (const event of this.queuedEvents) this.emitEvent(event);
      this.queuedEvents = [];
    }).catch(() => {
      // Socket failures are reported by the connection-state listener.
    });
  }

  close(): void {
    const socket = this.socket;
    this.socket = null;
    this.eventsReady = false;
    this.queuedEvents = [];
    if (socket && socket.readyState <= WebSocket.OPEN) socket.close();
    this.failPending(new Error("Connection closed."));
    this.setState("disconnected");
  }

  request<T = void>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error("CRIDE is not connected to Minecraft."));
    }
    const id = String(this.nextRequestId++);
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("Minecraft did not answer the request."));
      }, 10_000);
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject, timer });
      try {
        this.socket!.send(JSON.stringify({ id, method, params }));
      } catch (error) {
        window.clearTimeout(timer);
        this.pending.delete(id);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  subscribeConnectionState(listener: (state: CrideConnectionState) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  subscribeEvents(listener: (event: CrideServerEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  private receive(message: string): void {
    let response: RpcResponse | CrideServerEvent;
    try {
      response = JSON.parse(message) as RpcResponse | CrideServerEvent;
    } catch {
      return;
    }
    if ("type" in response) {
      if (response.type === "event") {
        if (this.eventsReady) this.emitEvent(response);
        else this.queuedEvents.push(response);
      }
      return;
    }
    const rpcResponse = response as RpcResponse;
    const pending = this.pending.get(rpcResponse.id);
    if (!pending) return;
    window.clearTimeout(pending.timer);
    this.pending.delete(rpcResponse.id);
    if (rpcResponse.ok) pending.resolve(rpcResponse.result);
    else pending.reject(new Error(rpcResponse.error || "Minecraft rejected the request."));
  }

  private emitEvent(event: CrideServerEvent): void {
    for (const listener of this.eventListeners) listener(event);
  }

  private failPending(error: Error): void {
    for (const pending of this.pending.values()) {
      window.clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
  }

  private setState(state: CrideConnectionState): void {
    if (this.state === state) return;
    this.state = state;
    for (const listener of this.listeners) listener(state);
  }
}

function webSocketUrl(): string {
  const configured = import.meta.env.VITE_CRIDE_WS_URL as string | undefined;
  if (configured) return configured;
  if (window.location.port === "5173") return "ws://127.0.0.1:6174/api";
  return `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}/api`;
}

function closeMessage(event: CloseEvent, fallback: string): string {
  if (!event.code || event.code === 1000) return fallback;
  return event.reason
    ? `${fallback} (${event.code}: ${event.reason})`
    : `${fallback} (WebSocket code ${event.code})`;
}
