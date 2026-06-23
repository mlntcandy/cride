import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { DeletePathDialog } from "./DeletePathDialog";
import { FileExplorer } from "./FileExplorer";

const handlers = {
  onOpen: vi.fn(async () => undefined),
  onToggleDir: vi.fn(async () => undefined),
  onMove: vi.fn(async () => undefined),
  onRename: vi.fn(async () => undefined),
  onDelete: vi.fn(async () => undefined),
  onDeleteImmediately: vi.fn(async () => undefined),
  onCreateFile: vi.fn(async () => undefined),
  onCreateDirectory: vi.fn(async () => undefined),
};

afterEach(cleanup);

describe("FileExplorer", () => {
  it("uses tree semantics and arrow-key navigation", async () => {
    const user = userEvent.setup();
    render(
      <FileExplorer
        files={[
          { kind: "dir", path: "/src", content: "" },
          { kind: "file", path: "/src/main.lua", content: "" },
          { kind: "file", path: "/startup.lua", content: "" },
        ]}
        selectedFile={null}
        collapsedDirs={new Set<string>()}
        renameRequest={null}
        {...handlers}
      />,
    );

    expect(screen.getByRole("tree", { name: "Workspace files" })).toBeInTheDocument();
    const source = screen.getByRole("treeitem", { name: /src/i });
    const main = screen.getByRole("treeitem", { name: /main.lua/i });
    source.focus();
    await user.keyboard("{ArrowDown}");
    expect(main).toHaveFocus();
  });

  it("renders rename input outside a button", async () => {
    render(
      <FileExplorer
        files={[{ kind: "file", path: "/startup.lua", content: "" }]}
        selectedFile={null}
        collapsedDirs={new Set<string>()}
        renameRequest={{ path: "/startup.lua", requestId: 1 }}
        {...handlers}
      />,
    );

    const input = await screen.findByRole("textbox", { name: "Rename startup.lua" });
    await waitFor(() => expect(input).toHaveFocus());
    expect(input.closest("button")).toBeNull();
  });

  it("does not replay a handled rename request when filesystem entries refresh", async () => {
    const user = userEvent.setup();
    const props = {
      selectedFile: null,
      collapsedDirs: new Set<string>(),
      renameRequest: { path: "/untitled.lua", requestId: 1 },
      ...handlers,
    };
    const { rerender } = render(
      <FileExplorer
        files={[{ kind: "file", path: "/untitled.lua", content: "" }]}
        {...props}
      />,
    );

    const input = await screen.findByRole("textbox", { name: "Rename untitled.lua" });
    await waitFor(() => expect(input).toHaveFocus());
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("textbox", { name: "Rename untitled.lua" })).not.toBeInTheDocument();

    rerender(
      <FileExplorer
        files={[
          { kind: "file", path: "/untitled.lua", content: "" },
          { kind: "file", path: "/event-added.lua", content: "" },
        ]}
        {...props}
      />,
    );

    expect(screen.queryByRole("textbox", { name: "Rename untitled.lua" })).not.toBeInTheDocument();
  });

  it("shows a lock on every read-only file and directory", () => {
    render(
      <FileExplorer
        files={[
          { kind: "dir", path: "/rom", content: "", readOnly: true },
          { kind: "file", path: "/rom/startup.lua", content: "", readOnly: true },
          { kind: "file", path: "/editable.lua", content: "", readOnly: false },
        ]}
        selectedFile={null}
        collapsedDirs={new Set<string>()}
        renameRequest={null}
        {...handlers}
      />,
    );

    expect(screen.getAllByLabelText("Read-only mount")).toHaveLength(2);
    expect(screen.getByRole("treeitem", { name: /editable.lua/i }))
      .not.toHaveAccessibleName(/read-only mount/i);
  });

  it("uses mount, folder, and Lua file icons", () => {
    const { container } = render(
      <FileExplorer
        files={[
          { kind: "dir", path: "/rom", content: "" },
          { kind: "dir", path: "/disk", content: "" },
          { kind: "dir", path: "/src", content: "" },
          { kind: "file", path: "/src/main.lua", content: "" },
          { kind: "file", path: "/notes.txt", content: "" },
        ]}
        selectedFile={null}
        collapsedDirs={new Set<string>()}
        renameRequest={null}
        {...handlers}
      />,
    );

    expect(container.querySelectorAll(".tree-icon-rom")).toHaveLength(1);
    expect(container.querySelectorAll(".tree-icon-disk")).toHaveLength(1);
    expect(container.querySelectorAll(".tree-icon-folder")).toHaveLength(1);
    expect(container.querySelectorAll(".tree-icon-lua")).toHaveLength(1);
    expect(container.querySelectorAll(".tree-icon-file")).toHaveLength(1);
  });

  it("collapses duplicate sibling directories with the same name", () => {
    const { container } = render(
      <FileExplorer
        files={[
          { kind: "dir", path: "/disk", content: "" },
          { kind: "dir", path: "/disk/", content: "", mountRoot: true },
          { kind: "file", path: "/disk/untitled.lua", content: "" },
        ]}
        selectedFile={null}
        collapsedDirs={new Set<string>()}
        renameRequest={null}
        {...handlers}
      />,
    );

    expect(container.querySelectorAll(".tree-icon-disk")).toHaveLength(1);
    expect(screen.getByRole("treeitem", { name: /disk/i })).toHaveAttribute("draggable", "false");
  });

  it("creates entries in a directory selected through context menus", async () => {
    handlers.onCreateFile.mockClear();
    handlers.onCreateDirectory.mockClear();
    const user = userEvent.setup();
    const view = render(
      <FileExplorer
        files={[
          { kind: "dir", path: "/src", content: "" },
          { kind: "file", path: "/src/main.lua", content: "" },
        ]}
        selectedFile={null}
        collapsedDirs={new Set<string>()}
        renameRequest={null}
        {...handlers}
      />,
    );
    const tree = within(view.container);

    await user.pointer({ target: tree.getByRole("treeitem", { name: /main.lua/i }), keys: "[MouseRight]" });
    await user.click(await screen.findByRole("menuitem", { name: "New file" }));
    expect(handlers.onCreateFile).toHaveBeenCalledWith("/src");

    await user.pointer({ target: tree.getByRole("treeitem", { name: /src/i }), keys: "[MouseRight]" });
    await user.click(await screen.findByRole("menuitem", { name: "New folder" }));
    expect(handlers.onCreateDirectory).toHaveBeenCalledWith("/src");

    await user.pointer({ target: tree.getByRole("tree", { name: "Workspace files" }), keys: "[MouseRight]" });
    await user.click(await screen.findByRole("menuitem", { name: "New file" }));
    expect(handlers.onCreateFile).toHaveBeenLastCalledWith("/");
  });

  it("disables all mutating actions for read-only entries", async () => {
    const user = userEvent.setup();
    const view = render(
      <FileExplorer
        files={[{ kind: "dir", path: "/rom", content: "", readOnly: true }]}
        selectedFile={null}
        collapsedDirs={new Set<string>()}
        renameRequest={null}
        {...handlers}
      />,
    );

    await user.pointer({
      target: within(view.container).getByRole("treeitem", { name: /rom/i }),
      keys: "[MouseRight]",
    });

    for (const name of ["New file", "New folder", "Rename", "Delete"]) {
      expect(await screen.findByRole("menuitem", { name })).toHaveAttribute("data-disabled");
    }
  });

  it("restores pointer interaction after opening delete from a context menu", async () => {
    handlers.onOpen.mockClear();
    const user = userEvent.setup();

    function DeleteHarness() {
      const [pending, setPending] = useState<{ path: string; kind: "file" | "dir" } | null>(null);
      return (
        <>
          <FileExplorer
            files={[{ kind: "file", path: "/startup.lua", content: "" }]}
            selectedFile={null}
            collapsedDirs={new Set<string>()}
            renameRequest={null}
            {...handlers}
            onDelete={async (path, kind) => setPending({ path, kind })}
          />
          {pending ? (
            <DeletePathDialog
              path={pending.path}
              kind={pending.kind}
              onDelete={async () => setPending(null)}
              onCancel={() => setPending(null)}
            />
          ) : null}
        </>
      );
    }

    const view = render(<DeleteHarness />);
    const file = within(view.container).getByRole("treeitem", { name: /startup.lua/i });
    await user.pointer({ target: file, keys: "[MouseRight]" });
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));
    await user.click(await screen.findByRole("button", { name: "Cancel" }));
    await user.click(file);

    expect(handlers.onOpen).toHaveBeenCalledWith("/startup.lua");
    expect(document.body.style.pointerEvents).not.toBe("none");
  });

  it("protects writable mount roots without locking their contents", async () => {
    const user = userEvent.setup();
    const view = render(
      <FileExplorer
        files={[
          { kind: "dir", path: "/disk", content: "", mountRoot: true },
          { kind: "file", path: "/disk/main.lua", content: "" },
        ]}
        selectedFile={null}
        collapsedDirs={new Set<string>()}
        renameRequest={null}
        {...handlers}
      />,
    );
    const tree = within(view.container);
    const disk = tree.getByRole("treeitem", { name: /disk/i });
    const child = tree.getByRole("treeitem", { name: /main.lua/i });

    expect(disk).toHaveAttribute("draggable", "false");
    expect(child).toHaveAttribute("draggable", "true");

    await user.pointer({ target: disk, keys: "[MouseRight]" });
    expect(await screen.findByRole("menuitem", { name: "New file" })).not.toHaveAttribute("data-disabled");
    expect(screen.getByRole("menuitem", { name: "Rename" })).toHaveAttribute("data-disabled");
    expect(screen.getByRole("menuitem", { name: "Delete" })).toHaveAttribute("data-disabled");
    await user.keyboard("{Escape}");

    await user.pointer({ target: child, keys: "[MouseRight]" });
    expect(await screen.findByRole("menuitem", { name: "Rename" })).not.toHaveAttribute("data-disabled");
    expect(screen.getByRole("menuitem", { name: "Delete" })).not.toHaveAttribute("data-disabled");
  });
});
