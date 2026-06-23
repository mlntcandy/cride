import {
  ChevronDownIcon,
  ChevronRightIcon,
  FileIcon,
  FilePlusIcon,
  FileTextIcon,
  LockClosedIcon,
  Pencil1Icon,
  ReloadIcon,
  TrashIcon,
} from "@radix-ui/react-icons";
import * as ContextMenu from "@radix-ui/react-context-menu";
import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import type { WorkspaceFile } from "../types";
import { basename, dirname } from "../utils/path";
import { beginFileDrag, clearFileDrag } from "../utils/dragState";
import { ChipIcon, FolderIcon, FolderPlusIcon, SaveIcon } from "./WorkspaceIcons";

type TreeNode = {
  kind: "file" | "dir";
  name: string;
  path: string;
  children: TreeNode[];
  readOnly: boolean;
  mountRoot: boolean;
};

type FileExplorerProps = {
  files: WorkspaceFile[];
  selectedFile: string | null;
  collapsedDirs: Set<string>;
  onOpen: (path: string) => Promise<void>;
  onToggleDir: (path: string) => Promise<void>;
  onMove: (sourcePath: string, targetDirectory: string) => Promise<void>;
  onRename: (path: string, newName: string) => Promise<void>;
  onDelete: (path: string, kind: WorkspaceFile["kind"]) => Promise<void>;
  onDeleteImmediately: (path: string, kind: WorkspaceFile["kind"]) => Promise<void>;
  onCreateFile: (directory: string) => Promise<void>;
  onCreateDirectory: (directory: string) => Promise<void>;
  renameRequest: { path: string; requestId: number } | null;
};

export function FileExplorer({
  files,
  selectedFile,
  collapsedDirs,
  onOpen,
  onToggleDir,
  onMove,
  onRename,
  onDelete,
  onDeleteImmediately,
  onCreateFile,
  onCreateDirectory,
  renameRequest,
}: FileExplorerProps) {
  const fileTree = useMemo(() => buildFileTree(files), [files]);
  const [draggingPath, setDraggingPath] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [freshlyCreatedPath, setFreshlyCreatedPath] = useState<string | null>(null);
  const [loadingPaths, setLoadingPaths] = useState<Set<string>>(new Set());
  const loadingPathsRef = useRef<Set<string>>(new Set());
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const handledRenameRequestRef = useRef<number | null>(null);

  async function runEntryAction(path: string, action: () => Promise<void>) {
    if (loadingPathsRef.current.has(path)) return;

    loadingPathsRef.current.add(path);
    setLoadingPaths(new Set(loadingPathsRef.current));
    try {
      await action();
    } finally {
      loadingPathsRef.current.delete(path);
      setLoadingPaths(new Set(loadingPathsRef.current));
    }
  }

  function beginRename(path: string) {
    setRenamingPath(path);
    setRenameValue(basename(path));
    requestAnimationFrame(() => {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    });
  }

  useEffect(() => {
    if (
      !renameRequest ||
      handledRenameRequestRef.current === renameRequest.requestId ||
      !files.some((file) => file.path === renameRequest.path)
    ) return;
    handledRenameRequestRef.current = renameRequest.requestId;
    setFreshlyCreatedPath(renameRequest.path);
    beginRename(renameRequest.path);
  }, [renameRequest?.requestId, files]);

  function beginExistingRename(path: string) {
    setFreshlyCreatedPath(null);
    beginRename(path);
  }

  function cancelRename() {
    setFreshlyCreatedPath(null);
    setRenamingPath(null);
  }

  async function commitRename(path: string) {
    const name = renameValue.trim();
    if (!name) {
      const kind = files.find((file) => file.path === path)?.kind;
      setRenamingPath(null);
      const deleteImmediately = freshlyCreatedPath === path;
      setFreshlyCreatedPath(null);
      if (!kind) return;
      if (deleteImmediately) {
        await onDeleteImmediately(path, kind);
      } else {
        await onDelete(path, kind);
      }
      return;
    }
    if (name === "." || name === ".." || name.includes("/") || name.includes("\\")) {
      renameInputRef.current?.focus();
      return;
    }
    const destination = joinPath(dirname(path), name);
    if (destination !== path && files.some((file) => file.path === destination)) {
      renameInputRef.current?.focus();
      return;
    }
    setRenamingPath(null);
    setFreshlyCreatedPath(null);
    if (destination !== path) await onRename(path, name);
  }

  function canDrop(sourcePath: string, targetDirectory: string) {
    if (files.find((file) => file.path === sourcePath)?.mountRoot) return false;
    if (sourcePath === targetDirectory || targetDirectory.startsWith(`${sourcePath}/`)) {
      return false;
    }
    const destination = joinPath(targetDirectory, basename(sourcePath));
    if (destination === sourcePath) return false;
    return !files.some((file) => file.path === destination);
  }

  function handleDragStart(event: DragEvent, path: string, kind: TreeNode["kind"]) {
    event.dataTransfer.effectAllowed = "copyMove";
    event.dataTransfer.setData("application/x-cride-path", path);
    if (kind === "file") {
      event.dataTransfer.setData("application/x-cride-file", path);
      beginFileDrag(path);
    } else {
      clearFileDrag();
    }
    setDraggingPath(path);
  }

  function handleDragOver(event: DragEvent, targetDirectory: string) {
    event.stopPropagation();
    const sourcePath =
      draggingPath || event.dataTransfer.getData("application/x-cride-path");
    if (!sourcePath || !canDrop(sourcePath, targetDirectory)) {
      setDropTarget(null);
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDropTarget(targetDirectory);
  }

  async function handleDrop(event: DragEvent, targetDirectory: string) {
    event.preventDefault();
    event.stopPropagation();
    const sourcePath =
      draggingPath || event.dataTransfer.getData("application/x-cride-path");
    setDropTarget(null);
    setDraggingPath(null);
    if (!sourcePath || !canDrop(sourcePath, targetDirectory)) return;
    await onMove(sourcePath, targetDirectory);
  }

  function handleDragEnd() {
    clearFileDrag();
    setDraggingPath(null);
    setDropTarget(null);
  }

  function handleTreeKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target instanceof HTMLInputElement) return;
    const current = event.target instanceof HTMLElement
      ? event.target.closest<HTMLElement>("[role='treeitem']")
      : null;
    if (!current) return;
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>("[role='treeitem']")];
    const index = items.indexOf(current);
    let target: HTMLElement | undefined;
    if (event.key === "ArrowDown") target = items[index + 1];
    if (event.key === "ArrowUp") target = items[index - 1];
    if (event.key === "Home") target = items[0];
    if (event.key === "End") target = items.at(-1);
    if (event.key === "ArrowRight" && current.getAttribute("aria-expanded") === "false") {
      current.click();
      event.preventDefault();
      return;
    }
    if (event.key === "ArrowLeft") {
      if (current.getAttribute("aria-expanded") === "true") {
        current.click();
        event.preventDefault();
        return;
      }
      const level = Number(current.getAttribute("aria-level") ?? 1);
      target = items.slice(0, index).reverse().find((item) =>
        Number(item.getAttribute("aria-level") ?? 1) < level,
      );
    }
    if (target) {
      event.preventDefault();
      target.focus();
    }
  }

  return (
    <div className="file-pane">
      <ContextMenu.Root modal={false}>
        <ContextMenu.Trigger asChild>
          <div
            aria-label="Workspace files"
            className={`tree-view${dropTarget === "/" ? " root-drop-target" : ""}`}
            onDragLeave={(event) => {
              if (event.currentTarget === event.target) setDropTarget(null);
            }}
            onDragOver={(event) => handleDragOver(event, "/")}
            onDrop={(event) => void handleDrop(event, "/")}
            onKeyDown={handleTreeKeyDown}
            role="tree"
          >
            <TreeNodes
              nodes={fileTree}
              depth={0}
              collapsedDirs={collapsedDirs}
              selectedFile={selectedFile}
              loadingPaths={loadingPaths}
              onOpen={(path) => runEntryAction(path, () => onOpen(path))}
              onToggleDir={(path) => runEntryAction(path, () => onToggleDir(path))}
              onMove={onMove}
              onRename={onRename}
              onDelete={onDelete}
              onCreateFile={onCreateFile}
              onCreateDirectory={onCreateDirectory}
              renamingPath={renamingPath}
              renameValue={renameValue}
              renameInputRef={renameInputRef}
              onRenameValueChange={setRenameValue}
              onBeginRename={beginExistingRename}
              onCommitRename={commitRename}
              onCancelRename={cancelRename}
              draggingPath={draggingPath}
              dropTarget={dropTarget}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
              onDragOver={handleDragOver}
              onDrop={handleDrop}
            />
          </div>
        </ContextMenu.Trigger>
        <ContextMenu.Portal>
          <ContextMenu.Content className="context-menu" collisionPadding={6}>
            <CreateMenuItems
              directory="/"
              onCreateFile={onCreateFile}
              onCreateDirectory={onCreateDirectory}
            />
          </ContextMenu.Content>
        </ContextMenu.Portal>
      </ContextMenu.Root>
    </div>
  );
}

type TreeNodesProps = Omit<
  FileExplorerProps,
  "files" | "renameRequest" | "onDeleteImmediately"
> & {
  nodes: TreeNode[];
  depth: number;
  loadingPaths: Set<string>;
  draggingPath: string | null;
  dropTarget: string | null;
  onDragStart: (event: DragEvent, path: string, kind: TreeNode["kind"]) => void;
  onDragEnd: () => void;
  onDragOver: (event: DragEvent, targetDirectory: string) => void;
  onDrop: (event: DragEvent, targetDirectory: string) => Promise<void>;
  renamingPath: string | null;
  renameValue: string;
  renameInputRef: React.RefObject<HTMLInputElement>;
  onRenameValueChange: (value: string) => void;
  onBeginRename: (path: string) => void;
  onCommitRename: (path: string) => Promise<void>;
  onCancelRename: () => void;
};

function TreeNodes({
  nodes,
  depth,
  loadingPaths,
  collapsedDirs,
  selectedFile,
  onOpen,
  onToggleDir,
  onMove,
  onRename,
  onDelete,
  onCreateFile,
  onCreateDirectory,
  draggingPath,
  dropTarget,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  renamingPath,
  renameValue,
  renameInputRef,
  onRenameValueChange,
  onBeginRename,
  onCommitRename,
  onCancelRename,
}: TreeNodesProps) {
  return nodes.map((node) => {
    const loading = loadingPaths.has(node.path);
    const rowClass = `tree-item tree-${node.kind}${selectedFile === node.path ? " active" : ""}${loading ? " loading" : ""}${draggingPath === node.path ? " dragging" : ""}${dropTarget === node.path ? " drop-target" : ""}`;
    const commonContent = (
      <>
        <span className="tree-mark">
          {node.kind === "dir" ? (collapsedDirs.has(node.path) ? <ChevronRightIcon /> : <ChevronDownIcon />) : null}
        </span>
        <TreeNodeIcon node={node} />
        {renamingPath === node.path ? (
          <RenameInput
            path={node.path}
            value={renameValue}
            inputRef={renameInputRef}
            onChange={onRenameValueChange}
            onCommit={onCommitRename}
            onCancel={onCancelRename}
          />
        ) : <span className="tree-item-name">{node.name}</span>}
        {loading ? <ReloadIcon className="tree-loading-icon" aria-label={`Loading ${node.kind === "dir" ? "folder" : "file"}`} /> : null}
        {node.readOnly ? (
          <LockClosedIcon className="tree-read-only-icon" aria-label="Read-only mount" />
        ) : null}
      </>
    );

    if (node.kind === "dir") {
      const collapsed = collapsedDirs.has(node.path);
      return (
        <div key={node.path}>
          <TreeItemMenu node={node} onRename={onBeginRename} onDelete={onDelete} onCreateFile={onCreateFile} onCreateDirectory={onCreateDirectory}>
            {renamingPath === node.path ? (
              <div
                aria-busy={loading}
                aria-expanded={!collapsed}
                aria-level={depth + 1}
                className={rowClass}
                role="treeitem"
                style={{ paddingLeft: `${8 + depth * 14}px` }}
                tabIndex={-1}
              >{commonContent}</div>
            ) : (
              <button
                aria-busy={loading}
                aria-expanded={!collapsed}
                aria-level={depth + 1}
                className={rowClass}
                draggable={!node.mountRoot && !node.readOnly}
                onDragEnd={onDragEnd}
                onDragStart={(event) => onDragStart(event, node.path, node.kind)}
                onDragOver={(event) => onDragOver(event, node.path)}
                onDrop={(event) => void onDrop(event, node.path)}
                onClick={() => void onToggleDir(node.path)}
                role="treeitem"
                style={{ paddingLeft: `${8 + depth * 14}px` }}
                type="button"
              >{commonContent}</button>
            )}
          </TreeItemMenu>
          {!collapsed ? (
            <div role="group">
              <TreeNodes
                nodes={node.children}
                depth={depth + 1}
                loadingPaths={loadingPaths}
                collapsedDirs={collapsedDirs}
                selectedFile={selectedFile}
                onOpen={onOpen}
                onToggleDir={onToggleDir}
                onMove={onMove}
                onRename={onRename}
                onDelete={onDelete}
                onCreateFile={onCreateFile}
                onCreateDirectory={onCreateDirectory}
                draggingPath={draggingPath}
                dropTarget={dropTarget}
                onDragStart={onDragStart}
                onDragEnd={onDragEnd}
                onDragOver={onDragOver}
                onDrop={onDrop}
                renamingPath={renamingPath}
                renameValue={renameValue}
                renameInputRef={renameInputRef}
                onRenameValueChange={onRenameValueChange}
                onBeginRename={onBeginRename}
                onCommitRename={onCommitRename}
                onCancelRename={onCancelRename}
              />
            </div>
          ) : null}
        </div>
      );
    }

    return (
      <TreeItemMenu key={node.path} node={node} onRename={onBeginRename} onDelete={onDelete} onCreateFile={onCreateFile} onCreateDirectory={onCreateDirectory}>
        {renamingPath === node.path ? (
          <div
            aria-busy={loading}
            aria-level={depth + 1}
            className={rowClass}
            role="treeitem"
            style={{ paddingLeft: `${8 + depth * 14}px` }}
            tabIndex={-1}
          >{commonContent}</div>
        ) : (
          <button
            aria-busy={loading}
            aria-level={depth + 1}
            className={rowClass}
            draggable={!node.mountRoot && !node.readOnly}
            onDragEnd={onDragEnd}
            onDragStart={(event) => onDragStart(event, node.path, node.kind)}
            onDragOver={(event) => {
              event.stopPropagation();
              onDragOver(event, dirname(node.path));
            }}
            onDrop={(event) => void onDrop(event, dirname(node.path))}
            onClick={() => void onOpen(node.path)}
            role="treeitem"
            style={{ paddingLeft: `${8 + depth * 14}px` }}
            type="button"
          >{commonContent}</button>
        )}
      </TreeItemMenu>
    );
  });
}

function TreeNodeIcon({ node }: { node: TreeNode }) {
  if (node.kind === "dir" && node.path === "/rom") {
    return <ChipIcon className="tree-entry-icon tree-icon-rom" />;
  }
  if (node.kind === "dir" && node.path === "/disk") {
    return <SaveIcon className="tree-entry-icon tree-icon-disk" />;
  }
  if (node.kind === "dir") {
    return <FolderIcon className="tree-entry-icon tree-icon-folder" />;
  }
  if (node.name.toLowerCase().endsWith(".lua")) {
    return <FileTextIcon className="tree-entry-icon tree-icon-lua" />;
  }
  return <FileIcon className="tree-entry-icon tree-icon-file" />;
}

function TreeItemMenu({
  node,
  onRename,
  onDelete,
  onCreateFile,
  onCreateDirectory,
  children,
}: {
  node: TreeNode;
  onRename: (path: string) => void;
  onDelete: (path: string, kind: WorkspaceFile["kind"]) => Promise<void>;
  onCreateFile: (directory: string) => Promise<void>;
  onCreateDirectory: (directory: string) => Promise<void>;
  children: React.ReactNode;
}) {
  return (
    <ContextMenu.Root modal={false}>
      <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content
          className="context-menu"
          collisionPadding={6}
          onCloseAutoFocus={(event) => event.preventDefault()}
        >
          <CreateMenuItems
            directory={node.kind === "dir" ? node.path : dirname(node.path)}
            disabled={node.readOnly}
            onCreateFile={onCreateFile}
            onCreateDirectory={onCreateDirectory}
          />
          <ContextMenu.Separator className="context-menu-separator" />
          <ContextMenu.Item
            className="context-menu-item"
            disabled={node.readOnly || node.mountRoot}
            onClick={() => onRename(node.path)}
          >
            <Pencil1Icon /> Rename
          </ContextMenu.Item>
          <ContextMenu.Separator className="context-menu-separator" />
          <ContextMenu.Item
            className="context-menu-item danger"
            disabled={node.readOnly || node.mountRoot}
            onClick={() => void onDelete(node.path, node.kind)}
          >
            <TrashIcon /> Delete
          </ContextMenu.Item>
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}

function CreateMenuItems({
  directory,
  disabled = false,
  onCreateFile,
  onCreateDirectory,
}: {
  directory: string;
  disabled?: boolean;
  onCreateFile: (directory: string) => Promise<void>;
  onCreateDirectory: (directory: string) => Promise<void>;
}) {
  return (
    <>
      <ContextMenu.Item
        className="context-menu-item"
        disabled={disabled}
        onClick={() => void onCreateFile(directory)}
      >
        <FilePlusIcon /> New file
      </ContextMenu.Item>
      <ContextMenu.Item
        className="context-menu-item"
        disabled={disabled}
        onClick={() => void onCreateDirectory(directory)}
      >
        <FolderPlusIcon /> New folder
      </ContextMenu.Item>
    </>
  );
}

function RenameInput({
  path,
  value,
  inputRef,
  onChange,
  onCommit,
  onCancel,
}: {
  path: string;
  value: string;
  inputRef: React.RefObject<HTMLInputElement>;
  onChange: (value: string) => void;
  onCommit: (path: string) => Promise<void>;
  onCancel: () => void;
}) {
  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    event.stopPropagation();
    if (event.key === "Enter") void onCommit(path);
    if (event.key === "Escape") onCancel();
  }

  return (
    <input
      ref={inputRef}
      className="tree-rename-input"
      value={value}
      aria-label={`Rename ${basename(path)}`}
      draggable={false}
      onBlur={() => void onCommit(path)}
      onChange={(event) => onChange(event.target.value)}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onDragStart={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onMouseDown={(event) => event.stopPropagation()}
      onKeyDown={handleKeyDown}
      onPointerDown={(event) => event.stopPropagation()}
    />
  );
}

function joinPath(directory: string, name: string) {
  return directory === "/" ? `/${name}` : `${directory}/${name}`;
}

function buildFileTree(entries: WorkspaceFile[]): TreeNode[] {
  const root: TreeNode = { kind: "dir", name: "/", path: "/", children: [], readOnly: false, mountRoot: true };
  const dirMap = new Map<string, TreeNode>([["/", root]]);
  const fileSet = new Set<string>();

  function ensureDir(path: string): TreeNode {
    const normalized = path === "" ? "/" : path;
    const existing = dirMap.get(normalized);
    if (existing) return existing;

    const parent = ensureDir(dirname(normalized));
    const node: TreeNode = {
      kind: "dir",
      name: basename(normalized),
      path: normalized,
      children: [],
      readOnly: false,
      mountRoot: false,
    };
    parent.children.push(node);
    dirMap.set(normalized, node);
    return node;
  }

  for (const entry of entries) {
    if (entry.kind === "dir" && entry.path !== "/") {
      const directory = ensureDir(entry.path);
      directory.readOnly = entry.readOnly === true;
      directory.mountRoot = entry.mountRoot === true;
    } else if (entry.kind === "file" && !fileSet.has(entry.path)) {
      ensureDir(dirname(entry.path)).children.push({
        kind: "file",
        name: basename(entry.path),
        path: entry.path,
        children: [],
        readOnly: entry.readOnly === true,
        mountRoot: entry.mountRoot === true,
      });
      fileSet.add(entry.path);
    }
  }

  root.children = deduplicateDirectories(root.children);
  sortTree(root.children);
  return root.children;
}

function deduplicateDirectories(nodes: TreeNode[]): TreeNode[] {
  const result: TreeNode[] = [];
  const directories = new Map<string, TreeNode>();

  for (const node of nodes) {
    if (node.kind !== "dir") {
      result.push(node);
      continue;
    }

    const existing = directories.get(node.name);
    if (!existing) {
      directories.set(node.name, node);
      result.push(node);
      continue;
    }

    existing.children.push(...node.children);
    existing.readOnly ||= node.readOnly;
    existing.mountRoot ||= node.mountRoot;
  }

  for (const directory of directories.values()) {
    directory.children = deduplicateDirectories(directory.children);
  }
  return result;
}

function sortTree(nodes: TreeNode[]) {
  nodes.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "dir" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  for (const node of nodes) {
    if (node.kind === "dir") sortTree(node.children);
  }
}
