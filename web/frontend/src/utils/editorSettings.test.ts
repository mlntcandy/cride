import { beforeEach, describe, expect, it } from "vitest";
import {
  defaultEditorSettings,
  loadEditorSettings,
  normalizeEditorSettings,
  saveEditorSettings,
} from "./editorSettings";

describe("editor settings", () => {
  beforeEach(() => {
    const values = new Map<string, string>();
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
      },
    });
  });

  it("loads defaults when no settings are saved", () => {
    expect(loadEditorSettings()).toEqual(defaultEditorSettings);
  });

  it("saves and loads editor settings from localStorage", () => {
    const settings = { highlightUnsupportedCharacters: false };

    saveEditorSettings(settings);

    expect(loadEditorSettings()).toEqual(settings);
  });

  it("normalizes missing settings to defaults", () => {
    expect(normalizeEditorSettings({})).toEqual(defaultEditorSettings);
  });

  it("ignores malformed saved settings", () => {
    window.localStorage.setItem("cride.editorSettings", "{");

    expect(loadEditorSettings()).toEqual(defaultEditorSettings);
  });
});
