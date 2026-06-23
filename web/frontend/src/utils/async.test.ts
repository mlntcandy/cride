import { describe, expect, it } from "vitest";
import { mapWithConcurrency } from "./async";

describe("mapWithConcurrency", () => {
  it("preserves order while enforcing its concurrency limit", async () => {
    let active = 0;
    let maximum = 0;
    const result = mapWithConcurrency([1, 2, 3, 4], 2, async (value) => {
      active += 1;
      maximum = Math.max(maximum, active);
      await new Promise<void>((resolve) => window.setTimeout(resolve, 1));
      active -= 1;
      return value * 2;
    });

    await expect(result).resolves.toEqual([2, 4, 6, 8]);
    expect(maximum).toBe(2);
  });

  it("rejects invalid limits", async () => {
    await expect(mapWithConcurrency([1], 0, async (value) => value)).rejects.toThrow(
      "positive integer",
    );
  });
});
