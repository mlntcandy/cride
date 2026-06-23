import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LuaLsWorkerClient } from "./luaLsWorkerClient";

class MockWorker extends EventTarget {
  postMessage = vi.fn();
  terminate = vi.fn();
}

describe("LuaLsWorkerClient", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("rejects commands that time out", async () => {
    const worker = new MockWorker();
    const client = new LuaLsWorkerClient(worker as unknown as Worker);
    const command = client.status();
    const rejection = expect(command).rejects.toThrow("timed out");

    await vi.advanceTimersByTimeAsync(15_000);

    await rejection;
    client.dispose();
  });

  it("enters a terminal failed state after a runtime error", async () => {
    const worker = new MockWorker();
    const client = new LuaLsWorkerClient(worker as unknown as Worker);
    worker.dispatchEvent(new MessageEvent("message", {
      data: { kind: "runtimeError", message: "WASM crashed" },
    }));

    await expect(client.status()).rejects.toThrow("has failed");
    client.dispose();
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it("rejects synchronous postMessage failures without leaving work pending", async () => {
    const worker = new MockWorker();
    worker.postMessage.mockImplementation(() => { throw new DOMException("clone failed"); });
    const client = new LuaLsWorkerClient(worker as unknown as Worker);

    await expect(client.status()).rejects.toThrow("clone failed");
    client.dispose();
  });
});
