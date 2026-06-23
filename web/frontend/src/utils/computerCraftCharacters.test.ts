import { describe, expect, it } from "vitest";
import {
  findUnsupportedComputerCraftCharacters,
  formatCodePoint,
} from "./computerCraftCharacters";

describe("findUnsupportedComputerCraftCharacters", () => {
  it("allows printable ASCII and tabs", () => {
    expect(findUnsupportedComputerCraftCharacters(["print\t('ok')"])).toEqual([]);
  });

  it("flags non-ASCII characters", () => {
    expect(findUnsupportedComputerCraftCharacters(["local y = '\u0443'"])).toEqual([
      {
        character: "\u0443",
        codePoint: 0x0443,
        lineNumber: 1,
        startColumn: 12,
        endColumn: 13,
      },
    ]);
  });

  it("uses UTF-16 columns for astral characters", () => {
    expect(findUnsupportedComputerCraftCharacters(["print('\u{1f600}')"])).toEqual([
      {
        character: "\u{1f600}",
        codePoint: 0x1f600,
        lineNumber: 1,
        startColumn: 8,
        endColumn: 10,
      },
    ]);
  });

  it("flags control characters other than tab", () => {
    expect(findUnsupportedComputerCraftCharacters(["a\u0000b"])).toEqual([
      {
        character: "\u0000",
        codePoint: 0,
        lineNumber: 1,
        startColumn: 2,
        endColumn: 3,
      },
    ]);
  });
});

describe("formatCodePoint", () => {
  it("formats Unicode code points", () => {
    expect(formatCodePoint(0x0443)).toBe("U+0443");
    expect(formatCodePoint(0x1f600)).toBe("U+1F600");
  });
});
