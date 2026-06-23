import { describe, expect, it } from "vitest";
import type { FileBuffer, WorkspaceFile } from "../types";
import {
  normalizeFilesystemEventPaths,
  preserveDirtyBufferContents,
  reconcileDirectory,
} from "./workspace";

describe("preserveDirtyBufferContents", () => {
  it("keeps unsaved editor content when filesystem discovery returns stale content", () => {
    const files: WorkspaceFile[] = [
      { kind: "file", path: "/startup.lua", content: "saved" },
      { kind: "file", path: "/lib.lua", content: "current" },
      { kind: "dir", path: "/new-folder", content: "" },
    ];
    const buffers: Record<string, FileBuffer> = {
      "/startup.lua": { content: "unsaved", dirty: true },
      "/lib.lua": { content: "old clean buffer", dirty: false },
    };

    expect(preserveDirtyBufferContents(files, buffers)).toEqual([
      { kind: "file", path: "/startup.lua", content: "unsaved" },
      { kind: "file", path: "/lib.lua", content: "current" },
      { kind: "dir", path: "/new-folder", content: "" },
    ]);
  });
});

describe("reconcileDirectory", () => {
  it("updates direct children while retaining loaded descendants of surviving directories", () => {
    const files: WorkspaceFile[] = [
      { kind: "dir", path: "/", content: "" },
      { kind: "dir", path: "/src", content: "" },
      { kind: "file", path: "/src/main.lua", content: "loaded" },
      { kind: "dir", path: "/removed", content: "" },
      { kind: "file", path: "/removed/old.lua", content: "old" },
    ];

    expect(reconcileDirectory(files, "/", [
      { kind: "dir", path: "/src", content: "" },
      { kind: "file", path: "/new.lua", content: "" },
    ])).toEqual([
      { kind: "dir", path: "/", content: "" },
      { kind: "file", path: "/src/main.lua", content: "loaded" },
      { kind: "dir", path: "/src", content: "" },
      { kind: "file", path: "/new.lua", content: "" },
    ]);
  });
});

describe("normalizeFilesystemEventPaths", () => {
  it("normalizes single and move event paths", () => {
    expect(normalizeFilesystemEventPaths("write", "src/main.lua")).toEqual(["/src/main.lua"]);
    expect(normalizeFilesystemEventPaths("move", "old.lua -> lib/new.lua")).toEqual([
      "/old.lua",
      "/lib/new.lua",
    ]);
  });
});
