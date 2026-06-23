import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CrideClient, type CrideConnectionState } from "./crideClient";

class MockWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static instances: MockWebSocket[] = [];

  readonly url: string;
  readyState = MockWebSocket.CONNECTING;
  sent: string[] = [];
  close = vi.fn(() => { this.readyState = MockWebSocket.CLOSED; });
  send = vi.fn((message: string) => { this.sent.push(message); });
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  open() {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.();
  }

  receive(value: unknown) {
    this.onmessage?.({ data: JSON.stringify(value) });
  }
}

describe("CrideClient", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    MockWebSocket.instances = [];
    vi.stubGlobal("WebSocket", MockWebSocket);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("closes and resets a timed-out connection", async () => {
    const client = new CrideClient();
    const states: CrideConnectionState[] = [];
    client.subscribeConnectionState((state) => states.push(state));
    const connection = client.connect();
    const rejection = expect(connection).rejects.toThrow("Could not reach");
    const socket = MockWebSocket.instances[0];

    await vi.advanceTimersByTimeAsync(5_000);

    await rejection;
    expect(socket.close).toHaveBeenCalledOnce();
    expect(states.at(-1)).toBe("disconnected");
    socket.open();
    expect(states.at(-1)).toBe("disconnected");
  });

  it("routes responses and clears pending requests", async () => {
    const client = new CrideClient();
    const connection = client.connect();
    const socket = MockWebSocket.instances[0];
    socket.open();
    await connection;

    const response = client.request<string>("read", { path: "/startup.lua" });
    const request = JSON.parse(socket.sent[1]) as { id: string };
    socket.receive({ id: request.id, ok: true, result: "print('ok')" });

    await expect(response).resolves.toBe("print('ok')");
  });

  it("subscribes once connected and routes pushed events", async () => {
    const client = new CrideClient();
    const events: string[] = [];
    client.subscribeEvents((event) => events.push(event.event));
    const connection = client.connect();
    const socket = MockWebSocket.instances[0];
    socket.open();
    await connection;

    const subscription = JSON.parse(socket.sent[0]) as { id: string; method: string };
    expect(subscription.method).toBe("events.subscribe");
    socket.receive({ id: subscription.id, ok: true, result: { paused: false } });
    socket.receive({
      type: "event",
      event: "filesystem.changed",
      data: { computerId: "computer-1", revision: 2, operation: "write", path: "/startup.lua" },
    });

    await Promise.resolve();
    expect(events).toEqual(["client.paused", "filesystem.changed"]);
  });
});
