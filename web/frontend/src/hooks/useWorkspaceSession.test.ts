import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useWorkspaceSession } from "./useWorkspaceSession";

describe("useWorkspaceSession", () => {
  it("updates its authoritative ref synchronously across sequential field changes", () => {
    const { result } = renderHook(() => useWorkspaceSession());

    act(() => {
      result.current.setFiles([{ kind: "file", path: "/new.lua", content: "" }]);
      result.current.setBuffers({ "/new.lua": { content: "draft", dirty: true } });
      result.current.setOpenTabs(["/new.lua"]);
      result.current.setSelectedFile("/new.lua");
      result.current.setEditorValue("draft");

      expect(result.current.stateRef.current).toEqual({
        files: [{ kind: "file", path: "/new.lua", content: "" }],
        buffers: { "/new.lua": { content: "draft", dirty: true } },
        openTabs: ["/new.lua"],
        selectedFile: "/new.lua",
        editorValue: "draft",
      });
    });

    expect(result.current.state).toEqual(result.current.stateRef.current);
  });
});
