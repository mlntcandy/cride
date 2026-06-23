import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import Editor from "@monaco-editor/react";
import { CloseFileDialog } from "./components/CloseFileDialog";
import { DeletePathDialog } from "./components/DeletePathDialog";
import { EditorPane } from "./components/EditorPane";
import { EditorTabs } from "./components/EditorTabs";
import { WorkspacePane } from "./components/WorkspacePane";
import { ConnectPanel } from "./components/ConnectPanel";
import { SettingsDialog } from "./components/SettingsDialog";
import { SwitchComputerDialog } from "./components/SwitchComputerDialog";
import { TopBar } from "./components/TopBar";
import { ReplPane } from "./components/ReplPane";
import { crideMonacoTheme } from "./monacoTheme";
import {
  createFile,
  connectRemote,
  createDirectory,
  deletePath,
  loadComputers,
  loadDirectory,
  loadWorkspace,
  movePath,
  readFile,
  reconnectRemote,
  saveFile,
  subscribeConnectionState,
  subscribeServerEvents,
} from "./services/workspaceClient";
import { luaLanguageService } from "./services/luaLanguageService";
import type { Computer, ComputerGroup, FileBuffer, WorkspaceFile } from "./types";
import { basename, dirname } from "./utils/path";
import {
  loadEditorSettings,
  saveEditorSettings,
  type EditorSettings,
} from "./utils/editorSettings";
import {
  normalizeFilesystemEventPaths,
  preserveDirtyBufferContents,
  reconcileDirectory,
} from "./utils/workspace";
import { useWorkspaceSession } from "./hooks/useWorkspaceSession";

export function App() {
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [connectionError, setConnectionError] = useState("");
  const [computers, setComputers] = useState<Computer[]>([]);
  const [computerGroups, setComputerGroups] = useState<ComputerGroup[]>([]);
  const [selectedComputerId, setSelectedComputerId] = useState<string | null>(
    null,
  );
  const {
    state: { files, buffers, openTabs, selectedFile, editorValue },
    stateRef: workspaceRef,
    update: updateWorkspace,
    setBuffers,
    setOpenTabs,
    setEditorValue,
  } = useWorkspaceSession();
  const [collapsedDirs, setCollapsedDirs] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState("");
  const [pendingComputerId, setPendingComputerId] = useState<string | null>(null);
  const [closePromptPath, setClosePromptPath] = useState<string | null>(null);
  const [deletePrompt, setDeletePrompt] = useState<{
    path: string;
    kind: WorkspaceFile["kind"];
  } | null>(null);
  const [renameRequest, setRenameRequest] = useState<{
    path: string;
    requestId: number;
  } | null>(null);
  const renameRequestIdRef = useRef(0);
  const connectionAttemptRef = useRef(0);
  const computerSwitchRef = useRef(0);
  const fileOpenRef = useRef(0);
  const minecraftConnectionRef = useRef(false);
  const loadedDirectoriesRef = useRef<Set<string>>(new Set());
  const revisionsRef = useRef<Map<string, number>>(new Map());
  const selectedComputerIdRef = useRef<string | null>(null);
  const filesystemRefreshTimerRef = useRef<number | null>(null);
  const filesystemRefreshRunningRef = useRef(false);
  const pendingFilesystemEventsRef = useRef<Map<string, {
    computerId: string;
    operation: string;
    path: string;
  }>>(new Map());
  const [editorReady, setEditorReady] = useState(false);
  const [editorSettings, setEditorSettings] = useState<EditorSettings>(() =>
    loadEditorSettings(),
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [replOpen, setReplOpen] = useState(false);
  const [connectionLost, setConnectionLost] = useState(false);
  const [gamePaused, setGamePaused] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [reconnectError, setReconnectError] = useState("");
  const editorRef = useRef<
    Parameters<NonNullable<ComponentProps<typeof Editor>["onMount"]>>[0] | null
  >(null);
  const editorWrapRef = useRef<HTMLDivElement | null>(null);

  const selectedBuffer = selectedFile ? buffers[selectedFile] : undefined;
  const dirty = selectedBuffer?.dirty ?? false;
  const selectedFileReadOnly = selectedFile
    ? files.find((file) => file.path === selectedFile)?.readOnly === true
    : false;
  const hasDirtyBuffers = Object.values(buffers).some((buffer) => buffer.dirty);
  selectedComputerIdRef.current = selectedComputerId;

  function replaceCurrentWorkspace(nextFiles: WorkspaceFile[]) {
    return luaLanguageService.replaceWorkspace(
      preserveDirtyBufferContents(nextFiles, workspaceRef.current.buffers),
    );
  }

  useEffect(() => subscribeConnectionState((state) => {
    if (state === "connected") {
      minecraftConnectionRef.current = true;
      setConnectionLost(false);
      setReconnectError("");
    } else if (state === "disconnected" && minecraftConnectionRef.current) {
      minecraftConnectionRef.current = false;
      setGamePaused(false);
      setConnectionLost(true);
    }
  }), []);

  useEffect(() => subscribeServerEvents((event) => {
    if (event.event === "client.paused") {
      setGamePaused(event.data.paused);
      return;
    }
    revisionsRef.current.set(event.data.computerId, event.data.revision);
    scheduleFilesystemEvent(event.data);
  }), []);

  useEffect(() => () => {
    if (filesystemRefreshTimerRef.current !== null) {
      window.clearTimeout(filesystemRefreshTimerRef.current);
    }
  }, []);

  useEffect(() => {
    if (!connected) return;
    let stopped = false;
    let refreshing = false;
    const refresh = async () => {
      if (refreshing) return;
      refreshing = true;
      try {
        const catalog = await loadComputers();
        const nextComputers = uniqueComputers(catalog.groups);
        if (!stopped) {
          setComputerGroups(catalog.groups);
          setComputers(nextComputers);
          const selectedId = selectedComputerIdRef.current;
          const selected = nextComputers.find((computer) => computer.id === selectedId);
          const previousRevision = selectedId ? revisionsRef.current.get(selectedId) : undefined;
          for (const computer of nextComputers) revisionsRef.current.set(computer.id, computer.revision);
          if (selected && previousRevision !== undefined && selected.revision !== previousRevision) {
            await refreshSelectedComputer(selected.id);
          }
        }
      } catch {
        // The connection-state listener handles transport loss. Individual
        // access changes should not tear down an open editor workspace.
      } finally {
        refreshing = false;
      }
    };
    const timer = window.setInterval(() => void refresh(), 2_000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [connected]);

  async function retryConnection() {
    setReconnecting(true);
    setReconnectError("");
    try {
      await reconnectRemote();
    } catch (error) {
      setReconnectError(error instanceof Error ? error.message : "Reconnect failed.");
    } finally {
      setReconnecting(false);
    }
  }

  function setupMonacoTheme(
    monaco: Parameters<
      NonNullable<ComponentProps<typeof Editor>["beforeMount"]>
    >[0],
  ) {
    monaco.editor.defineTheme("cride-dark", crideMonacoTheme);
    void luaLanguageService.start(monaco, files);
  }

  function handleEditorMount(
    editor: Parameters<
      NonNullable<ComponentProps<typeof Editor>["onMount"]>
    >[0],
  ) {
    editorRef.current = editor;
    setEditorReady(true);
    if (selectedFile) {
      void luaLanguageService.openDocument(selectedFile, editorValue);
    }
    // Ensure first layout uses actual container size.
    requestAnimationFrame(() => editor.layout());
  }

  useEffect(() => {
    const wrap = editorWrapRef.current;
    const editor = editorRef.current;
    if (!wrap || !editor) return;

    const resizeObserver = new ResizeObserver(() => {
      editor.layout();
    });
    resizeObserver.observe(wrap);

    return () => {
      resizeObserver.disconnect();
    };
  }, [editorReady]);
  const selectedComputer =
    computers.find((computer) => computer.id === selectedComputerId) ?? null;

  useEffect(() => {
    saveEditorSettings(editorSettings);
  }, [editorSettings]);

  async function bootstrap() {
      const catalog = await loadComputers();
      const nextComputers = uniqueComputers(catalog.groups);
      setComputerGroups(catalog.groups);
      setComputers(nextComputers);
      revisionsRef.current = new Map(nextComputers.map((computer) => [computer.id, computer.revision]));

      const initialComputer =
        nextComputers.find((computer) => computer.online) ?? nextComputers[0];
      if (!initialComputer) return;

      await switchComputer(initialComputer.id);
  }

  const handleConnect = async () => {
    const attempt = ++connectionAttemptRef.current;
    setConnecting(true);
    setConnectionError("");
    try {
      await connectRemote();
      if (attempt !== connectionAttemptRef.current) return;
      await bootstrap();
      setConnected(true);
    } catch (error) {
      if (attempt === connectionAttemptRef.current) {
        setConnectionError(error instanceof Error ? error.message : "Connection failed.");
      }
    } finally {
      if (attempt === connectionAttemptRef.current) setConnecting(false);
    }
  };

  useEffect(() => {
    void handleConnect();
    return () => {
      connectionAttemptRef.current += 1;
      computerSwitchRef.current += 1;
      fileOpenRef.current += 1;
    };
  }, []);

  useEffect(() => {
    if (!hasDirtyBuffers) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [hasDirtyBuffers]);

  async function requestComputerSwitch(computerId: string) {
    if (computerId === selectedComputerIdRef.current) return;
    if (Object.values(workspaceRef.current.buffers).some((buffer) => buffer.dirty)) {
      setPendingComputerId(computerId);
      return;
    }
    await switchComputer(computerId);
  }

  async function switchComputer(computerId: string) {
    const generation = ++computerSwitchRef.current;
    fileOpenRef.current += 1;
    setActionError("");
    try {
      const discoveredFiles = await loadWorkspace(computerId);
      if (generation !== computerSwitchRef.current) return;
      const startup = discoveredFiles.find(
        (file) => file.path === "/startup.lua" && file.kind === "file",
      );
      const startupContent = startup ? await readFile(computerId, startup.path) : null;
      if (generation !== computerSwitchRef.current) return;
      const nextFiles = startup
        ? discoveredFiles.map((file) => file.path === startup.path
          ? { ...file, content: startupContent ?? "" }
          : file)
        : discoveredFiles;
      await luaLanguageService.replaceWorkspace(nextFiles);
      if (generation !== computerSwitchRef.current) return;

      const nextBuffers = startup ? { [startup.path]: { content: startupContent ?? "", dirty: false } } : {};
      const nextTabs = startup ? [startup.path] : [];
      const nextSelected = startup?.path ?? null;
      loadedDirectoriesRef.current = new Set(["/"]);
      updateWorkspace({
        files: nextFiles,
        buffers: nextBuffers,
        openTabs: nextTabs,
        selectedFile: nextSelected,
        editorValue: startupContent ?? "",
      });
      selectedComputerIdRef.current = computerId;
      setSelectedComputerId(computerId);
      setCollapsedDirs(new Set(
        nextFiles
        .filter((file) => file.kind === "dir" && file.path !== "/")
        .map((file) => file.path),
      ));
      setClosePromptPath(null);
      setDeletePrompt(null);
      setRenameRequest(null);
    } catch (error) {
      if (generation === computerSwitchRef.current) {
        setActionError(error instanceof Error ? error.message : "Could not switch computers.");
      }
    }
  }

  async function refreshSelectedComputer(computerId: string) {
    if (selectedComputerIdRef.current !== computerId) return;
    const directories = [...loadedDirectoriesRef.current];
    const directoryEntries = await Promise.all(directories.map(async (directory) => {
      try {
        return await loadDirectory(computerId, directory);
      } catch {
        return [];
      }
    }));
    if (selectedComputerIdRef.current !== computerId) return;

    const previousFiles = new Map(workspaceRef.current.files.map((file) => [file.path, file]));
    const discovered = new Map<string, WorkspaceFile>();
    discovered.set("/", { kind: "dir", path: "/", content: "" });
    for (const entry of directoryEntries.flat()) {
      const previous = previousFiles.get(entry.path);
      discovered.set(entry.path, previous ? { ...entry, content: previous.content } : entry);
    }

    const cleanOpenFiles = workspaceRef.current.openTabs.filter((path) => {
      const file = discovered.get(path);
      return file?.kind === "file" && !workspaceRef.current.buffers[path]?.dirty;
    });
    const contents = await Promise.all(cleanOpenFiles.map(async (path) => {
      try {
        return [path, await readFile(computerId, path)] as const;
      } catch {
        return null;
      }
    }));
    if (selectedComputerIdRef.current !== computerId) return;

    for (const result of contents) {
      if (!result) continue;
      const [path, content] = result;
      const file = discovered.get(path);
      if (file) discovered.set(path, { ...file, content });
    }
    const current = workspaceRef.current;
    let nextFiles = [...discovered.values()];
    const discoveredPaths = new Set(nextFiles.map((file) => file.path));
    nextFiles = [
      ...nextFiles,
      ...current.files.filter((file) =>
        file.kind === "file" &&
        !discoveredPaths.has(file.path) &&
        current.buffers[file.path]?.dirty
      ),
    ];
    const nextFilePaths = new Set(nextFiles.map((file) => file.path));
    const nextBuffers = { ...current.buffers };
    for (const result of contents) {
      if (!result) continue;
      const [path, content] = result;
      if (!nextBuffers[path]?.dirty) nextBuffers[path] = { content, dirty: false };
    }
    const nextTabs = current.openTabs.filter((path) => {
      if (nextFilePaths.has(path)) return true;
      delete nextBuffers[path];
      return false;
    });
    const nextSelected = current.selectedFile && nextTabs.includes(current.selectedFile)
      ? current.selectedFile
      : nextTabs[0] ?? null;
    const activePath = nextSelected;
    const activeContent = contents.find((result) => result?.[0] === activePath)?.[1];
    const nextEditorValue = activeContent !== undefined && !nextBuffers[activePath!]?.dirty
      ? activeContent
      : activePath ? nextBuffers[activePath]?.content ?? "" : "";
    updateWorkspace({
      files: nextFiles,
      buffers: nextBuffers,
      openTabs: nextTabs,
      selectedFile: nextSelected,
      editorValue: nextEditorValue,
    });
    await replaceCurrentWorkspace(nextFiles);
  }

  function scheduleFilesystemEvent(event: {
    computerId: string;
    operation: string;
    path: string;
  }) {
    const key = `${event.computerId}\0${event.operation}\0${event.path}`;
    pendingFilesystemEventsRef.current.set(key, event);
    if (filesystemRefreshTimerRef.current !== null || filesystemRefreshRunningRef.current) return;
    filesystemRefreshTimerRef.current = window.setTimeout(() => {
      filesystemRefreshTimerRef.current = null;
      void drainFilesystemRefreshes();
    }, 75);
  }

  async function drainFilesystemRefreshes() {
    if (filesystemRefreshRunningRef.current) return;
    filesystemRefreshRunningRef.current = true;
    try {
      while (pendingFilesystemEventsRef.current.size > 0) {
        const computerId = selectedComputerIdRef.current;
        if (!computerId) {
          pendingFilesystemEventsRef.current.clear();
          return;
        }
        const events = [...pendingFilesystemEventsRef.current.entries()]
          .filter(([, event]) => event.computerId === computerId);
        if (events.length === 0) {
          pendingFilesystemEventsRef.current.clear();
          return;
        }
        for (const [key] of events) pendingFilesystemEventsRef.current.delete(key);
        try {
          for (const [, event] of events) await refreshFilesystemEvent(event);
        } catch (error) {
          setActionError(`Could not refresh changed files: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    } finally {
      filesystemRefreshRunningRef.current = false;
      if (pendingFilesystemEventsRef.current.size > 0 && filesystemRefreshTimerRef.current === null) {
        filesystemRefreshTimerRef.current = window.setTimeout(() => {
          filesystemRefreshTimerRef.current = null;
          void drainFilesystemRefreshes();
        }, 75);
      }
    }
  }

  async function refreshFilesystemEvent(event: {
    computerId: string;
    operation: string;
    path: string;
  }) {
    if (selectedComputerIdRef.current !== event.computerId) return;
    const affectedPaths = normalizeFilesystemEventPaths(event.operation, event.path);
    const directories = [...new Set(affectedPaths.map(dirname))]
      .filter((directory) => loadedDirectoriesRef.current.has(directory));
    let nextFiles = workspaceRef.current.files;

    for (const directory of directories) {
      const entries = await loadDirectory(event.computerId, directory);
      if (selectedComputerIdRef.current !== event.computerId) return;
      nextFiles = reconcileDirectory(nextFiles, directory, entries);
    }

    const current = workspaceRef.current;
    const nextPathSet = new Set(nextFiles.map((file) => file.path));
    const dirtyOrphans = current.files.filter((file) =>
      file.kind === "file" &&
      !nextPathSet.has(file.path) &&
      current.buffers[file.path]?.dirty
    );
    nextFiles = [...nextFiles, ...dirtyOrphans];
    for (const file of dirtyOrphans) nextPathSet.add(file.path);

    const nextBuffers = { ...current.buffers };
    let nextTabs = current.openTabs.filter((path) => {
      if (nextPathSet.has(path)) return true;
      delete nextBuffers[path];
      void luaLanguageService.closeDocument(path);
      return false;
    });
    let nextSelected = current.selectedFile && nextTabs.includes(current.selectedFile)
      ? current.selectedFile
      : nextTabs[0] ?? null;
    let nextEditorValue = nextSelected ? nextBuffers[nextSelected]?.content ?? "" : "";
    let changedOpenDocument: { path: string; content: string } | null = null;

    if (event.operation === "write") {
      const path = affectedPaths[0];
      const buffer = nextBuffers[path];
      if (buffer && !buffer.dirty && nextPathSet.has(path)) {
        const content = await readFile(event.computerId, path);
        if (selectedComputerIdRef.current !== event.computerId) return;
        nextBuffers[path] = { content, dirty: false };
        nextFiles = nextFiles.map((file) => file.path === path ? { ...file, content } : file);
        if (nextSelected === path) nextEditorValue = content;
        changedOpenDocument = { path, content };
      }
    }

    const existingDirectories = new Set(
      nextFiles.filter((file) => file.kind === "dir").map((file) => file.path),
    );
    loadedDirectoriesRef.current = new Set(
      [...loadedDirectoriesRef.current].filter((directory) =>
        directory === "/" || existingDirectories.has(directory)
      ),
    );
    updateWorkspace({
      files: nextFiles,
      buffers: nextBuffers,
      openTabs: nextTabs,
      selectedFile: nextSelected,
      editorValue: nextEditorValue,
    });
    if (changedOpenDocument) {
      await luaLanguageService.openDocument(
        changedOpenDocument.path,
        changedOpenDocument.content,
      );
    }
    await replaceCurrentWorkspace(nextFiles);
  }

  useEffect(() => {
    function onKeyDown(evt: KeyboardEvent) {
      const saveCombo =
        (evt.ctrlKey || evt.metaKey) && evt.key.toLowerCase() === "s";
      if (!saveCombo) return;
      evt.preventDefault();
      void handleSave();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedFile, editorValue, dirty, saving]);

  async function openFile(path: string) {
    const computerId = selectedComputerIdRef.current;
    if (!computerId) return;
    const generation = ++fileOpenRef.current;
    const existing = workspaceRef.current.buffers[path];
    if (existing) {
      updateWorkspace((current) => ({
        ...current,
        selectedFile: path,
        openTabs: current.openTabs.includes(path) ? current.openTabs : [...current.openTabs, path],
        editorValue: existing.content,
      }));
      return;
    }

    const content = await readFile(computerId, path);
    if (generation !== fileOpenRef.current || selectedComputerIdRef.current !== computerId) return;
    // Hydrate the persistent Monaco/LSP document before rendering the path.
    // Workspace discovery only has file names, so its placeholder content is empty.
    const documentReady = luaLanguageService.openDocument(path, content);
    // Do not bind Monaco to this path until its value is ready. Binding the
    // persistent model with the previous file's value (or an empty value after
    // closing the last tab) makes Monaco track existing diagnostics through a
    // full-model replacement and collapses their ranges at the end of the file.
    updateWorkspace((current) => ({
      ...current,
      files: current.files.map((file) => file.path === path ? { ...file, content } : file),
      buffers: { ...current.buffers, [path]: { content, dirty: false } },
      editorValue: content,
      selectedFile: path,
      openTabs: current.openTabs.includes(path) ? current.openTabs : [...current.openTabs, path],
    }));
    await documentReady;
  }

  useEffect(() =>
    luaLanguageService.setOpenFileHandler((path, selection) => {
      void openFile(path).then(() => {
        requestAnimationFrame(() => {
          const editor = editorRef.current;
          if (!editor || !selection) return;
          if ("startLineNumber" in selection) {
            editor.setSelection(selection);
            editor.revealRangeInCenter(selection);
          } else {
            editor.setPosition(selection);
            editor.revealPositionInCenter(selection);
          }
          editor.focus();
        });
      });
    }),
  [buffers]);

  async function handleSave() {
    const computerId = selectedComputerIdRef.current;
    const path = workspaceRef.current.selectedFile;
    if (!computerId || !path || saving || workspaceRef.current.files.find((file) => file.path === path)?.readOnly) return;
    const content = editorValue;
    setSaving(true);
    setActionError("");
    try {
      await saveFile(computerId, path, content);
      updateWorkspace((current) => ({
        ...current,
        files: current.files.map((file) => file.path === path ? { ...file, content } : file),
        buffers: { ...current.buffers, [path]: { content, dirty: false } },
      }));
      try {
        await luaLanguageService.saveDocument(path, content);
      } catch (error) {
        setActionError(`File saved, but Lua tooling could not refresh: ${error instanceof Error ? error.message : String(error)}`);
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not save the file.");
    } finally {
      setSaving(false);
    }
  }

  async function saveAllDirtyBuffers() {
    const computerId = selectedComputerIdRef.current;
    if (!computerId) return;
    const readOnlyPaths = new Set(workspaceRef.current.files.filter((file) => file.readOnly).map((file) => file.path));
    const entries = Object.entries(workspaceRef.current.buffers).filter(([path, buffer]) =>
      buffer.dirty && !readOnlyPaths.has(path)
    );
    setSaving(true);
    setActionError("");
    try {
      for (const [path, buffer] of entries) {
        await saveFile(computerId, path, buffer.content);
        updateWorkspace((current) => ({
          ...current,
          files: current.files.map((file) =>
            file.path === path ? { ...file, content: buffer.content } : file
          ),
          buffers: { ...current.buffers, [path]: { ...buffer, dirty: false } },
        }));
        try {
          await luaLanguageService.saveDocument(path, buffer.content);
        } catch (error) {
          setActionError(`Files saved, but Lua tooling could not refresh: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not save all files.");
      throw error;
    } finally {
      setSaving(false);
    }
  }

  async function handleNewFile(directory = "/") {
    if (!selectedComputerId) return;
    let suffix = 1;
    let path = directory === "/" ? "/untitled.lua" : `${directory}/untitled.lua`;
    const existingPaths = new Set(files.map((file) => file.path));
    while (existingPaths.has(path)) {
      suffix += 1;
      path = directory === "/" ? `/untitled-${suffix}.lua` : `${directory}/untitled-${suffix}.lua`;
    }

    setActionError("");
    try {
      await createFile(selectedComputerId, path);
      fileOpenRef.current += 1;
      const nextFile: WorkspaceFile = { kind: "file", path, content: "" };
      const nextFiles = [...workspaceRef.current.files.filter((file) => file.path !== path), nextFile];
      const nextBuffers = { ...workspaceRef.current.buffers, [path]: { content: "", dirty: true } };
      const nextTabs = workspaceRef.current.openTabs.includes(path)
        ? workspaceRef.current.openTabs
        : [...workspaceRef.current.openTabs, path];
      updateWorkspace((current) => ({
        ...current,
        files: nextFiles,
        buffers: nextBuffers,
        openTabs: nextTabs,
        selectedFile: path,
        editorValue: "",
      }));
      await Promise.all([
        luaLanguageService.openDocument(path, ""),
        replaceCurrentWorkspace(nextFiles),
      ]);
      renameRequestIdRef.current += 1;
      setRenameRequest({ path, requestId: renameRequestIdRef.current });
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not create the file.");
    }
  }

  async function handleNewFolder(directory = "/") {
    if (!selectedComputerId) return;
    let suffix = 1;
    let path = directory === "/" ? "/untitled-folder" : `${directory}/untitled-folder`;
    const existingPaths = new Set(files.map((file) => file.path));
    while (existingPaths.has(path)) {
      suffix += 1;
      path = directory === "/" ? `/untitled-folder-${suffix}` : `${directory}/untitled-folder-${suffix}`;
    }

    await createDirectory(selectedComputerId, path);
    loadedDirectoriesRef.current.add(path);
    const nextDirectory: WorkspaceFile = { kind: "dir", path, content: "" };
    const nextFiles = [
      ...workspaceRef.current.files.filter((file) => file.path !== path),
      nextDirectory,
    ];
    updateWorkspace((current) => ({ ...current, files: nextFiles }));
    setCollapsedDirs((current) => {
      const next = new Set(current);
      next.delete("/");
      next.delete(path);
      return next;
    });
    await replaceCurrentWorkspace(nextFiles);
    renameRequestIdRef.current += 1;
    setRenameRequest({ path, requestId: renameRequestIdRef.current });
  }

  function requestCloseTab(path: string) {
    const buffer = buffers[path];
    if (buffer?.dirty) {
      setClosePromptPath(path);
      return;
    }
    void performCloseTab(path, "discard");
  }

  async function performCloseTab(path: string, mode: "save" | "discard") {
    if (mode === "save") {
      const buffer = buffers[path];
      if (buffer) {
        if (!selectedComputerId) return;
        if (workspaceRef.current.files.find((file) => file.path === path)?.readOnly) return;
        await saveFile(selectedComputerId, path, buffer.content);
        await luaLanguageService.saveDocument(path, buffer.content);
      }
    }

    await luaLanguageService.closeDocument(path);

    updateWorkspace((current) => {
      const index = current.openTabs.indexOf(path);
      if (index < 0) return current;
      const nextBuffers = { ...current.buffers };
      delete nextBuffers[path];
      const nextTabs = current.openTabs.filter((candidate) => candidate !== path);
      const nextSelected = current.selectedFile === path
        ? nextTabs[index] ?? nextTabs[index - 1] ?? null
        : current.selectedFile;
      return {
        ...current,
        buffers: nextBuffers,
        openTabs: nextTabs,
        selectedFile: nextSelected,
        editorValue: nextSelected ? nextBuffers[nextSelected]?.content ?? "" : "",
      };
    });
  }

  async function toggleDir(path: string) {
    const expanding = collapsedDirs.has(path);
    if (expanding && !loadedDirectoriesRef.current.has(path) && selectedComputerId) {
      const children = await loadDirectory(selectedComputerId, path);
      loadedDirectoriesRef.current.add(path);
      const current = workspaceRef.current;
      const existing = new Set(current.files.map((file) => file.path));
      const nextFiles = [...current.files, ...children.filter((file) => !existing.has(file.path))];
      updateWorkspace({ ...current, files: nextFiles });
      void replaceCurrentWorkspace(nextFiles);
      setCollapsedDirs((current) => {
        const next = new Set(current);
        for (const child of children) {
          if (child.kind === "dir") next.add(child.path);
        }
        next.delete(path);
        return next;
      });
      return;
    }
    setCollapsedDirs((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  }

  async function handleMove(sourcePath: string, targetDirectory: string) {
    const destinationPath =
      targetDirectory === "/"
        ? `/${basename(sourcePath)}`
        : `${targetDirectory}/${basename(sourcePath)}`;
    await relocatePath(sourcePath, destinationPath, targetDirectory);
  }

  async function handleRename(sourcePath: string, newName: string) {
    const parentDirectory = dirname(sourcePath);
    const destinationPath =
      parentDirectory === "/" ? `/${newName}` : `${parentDirectory}/${newName}`;
    await relocatePath(sourcePath, destinationPath, parentDirectory);
  }

  async function relocatePath(
    sourcePath: string,
    destinationPath: string,
    expandedDirectory: string,
  ) {
    if (!selectedComputerId) return;
    if (
      destinationPath === sourcePath ||
      expandedDirectory === sourcePath ||
      expandedDirectory.startsWith(`${sourcePath}/`)
    ) {
      return;
    }

    const affectedPaths = files
      .filter(
        (file) =>
          file.path === sourcePath || file.path.startsWith(`${sourcePath}/`),
      )
      .map((file) => file.path);
    const affectedSet = new Set(affectedPaths);
    const remap = (path: string) =>
      affectedSet.has(path)
        ? `${destinationPath}${path.slice(sourcePath.length)}`
        : path;
    const destinationPaths = new Set(affectedPaths.map(remap));
    if (
      files.some(
        (file) => !affectedSet.has(file.path) && destinationPaths.has(file.path),
      )
    ) {
      return;
    }

    await movePath(selectedComputerId, sourcePath, destinationPath);

    loadedDirectoriesRef.current = new Set(
      [...loadedDirectoriesRef.current].map((directory) =>
        directory === sourcePath || directory.startsWith(`${sourcePath}/`)
          ? `${destinationPath}${directory.slice(sourcePath.length)}`
          : directory,
      ),
    );

    const nextBuffers: Record<string, FileBuffer> = {};
    for (const [path, buffer] of Object.entries(buffers)) {
      nextBuffers[remap(path)] = buffer;
    }
    const nextFiles = files.map((file) => ({
      ...file,
      path: remap(file.path),
      content: buffers[file.path]?.content ?? file.content,
    }));

    updateWorkspace((current) => ({
      ...current,
      files: nextFiles,
      buffers: nextBuffers,
      openTabs: current.openTabs.map(remap),
      selectedFile: current.selectedFile ? remap(current.selectedFile) : null,
    }));
    setClosePromptPath((current) => (current ? remap(current) : null));
    setCollapsedDirs((current) => {
      const next = new Set([...current].map((path) => remap(path)));
      next.delete(expandedDirectory);
      return next;
    });
    await replaceCurrentWorkspace(nextFiles);
  }

  async function handleDelete(path: string, kind: WorkspaceFile["kind"]) {
    setDeletePrompt({ path, kind });
  }

  async function performDelete(path: string) {
    if (!selectedComputerId) return;
    const affectedFiles = files.filter(
      (file) => file.path === path || file.path.startsWith(`${path}/`),
    );
    if (affectedFiles.length === 0) return;

    const affectedPaths = new Set(affectedFiles.map((file) => file.path));
    const affectedOpenTabs = openTabs.filter((tabPath) => affectedPaths.has(tabPath));
    await Promise.all(
      affectedOpenTabs.map((tabPath) => luaLanguageService.closeDocument(tabPath)),
    );
    await deletePath(selectedComputerId, path);
    loadedDirectoriesRef.current = new Set(
      [...loadedDirectoriesRef.current].filter(
        (directory) => directory !== path && !directory.startsWith(`${path}/`),
      ),
    );

    const nextFiles = files.filter((file) => !affectedPaths.has(file.path));
    const nextTabs = openTabs.filter((tabPath) => !affectedPaths.has(tabPath));
    const nextBuffers = { ...buffers };
    for (const affectedPath of affectedPaths) delete nextBuffers[affectedPath];

    let nextSelectedFile = selectedFile;
    if (selectedFile && affectedPaths.has(selectedFile)) {
      const selectedIndex = openTabs.indexOf(selectedFile);
      nextSelectedFile = nextTabs[selectedIndex] ?? nextTabs[selectedIndex - 1] ?? null;
    }

    updateWorkspace((current) => ({
      ...current,
      files: nextFiles,
      openTabs: nextTabs,
      buffers: nextBuffers,
      selectedFile: nextSelectedFile,
      editorValue: nextSelectedFile ? nextBuffers[nextSelectedFile]?.content ?? "" : "",
    }));
    setClosePromptPath((current) =>
      current && affectedPaths.has(current) ? null : current,
    );
    setCollapsedDirs((current) =>
      new Set(
        [...current].filter(
          (directory) => directory !== path && !directory.startsWith(`${path}/`),
        ),
      ),
    );
    await replaceCurrentWorkspace(nextFiles);
  }

  function handleTabReorder(sourcePath: string, insertionIndex: number) {
    setOpenTabs((current) => {
      const sourceIndex = current.indexOf(sourcePath);
      if (sourceIndex < 0) return current;
      const next = current.filter((path) => path !== sourcePath);
      const adjustedIndex = Math.max(
        0,
        Math.min(next.length, insertionIndex - (insertionIndex > sourceIndex ? 1 : 0)),
      );
      next.splice(adjustedIndex, 0, sourcePath);
      return next;
    });
  }

  async function handleEditorDrop(path: string) {
    if (!files.some((file) => file.kind === "file" && file.path === path)) return;
    await openFile(path);
    requestAnimationFrame(() => editorRef.current?.focus());
  }

  function insertPeripheralWrap(name: string) {
    const editor = editorRef.current;
    const selection = editor?.getSelection();
    if (!editor || !selection || !selectedFile || selectedFileReadOnly) return;
    editor.pushUndoStop();
    editor.executeEdits("peripheral-browser", [{
      range: selection,
      text: `peripheral.wrap(${JSON.stringify(name)})`,
      forceMoveMarkers: true,
    }]);
    editor.pushUndoStop();
    editor.focus();
  }

  if (!connected) {
    return (
      <main className="app-shell connect-shell">
        <ConnectPanel onConnect={handleConnect} busy={connecting} error={connectionError} />
      </main>
    );
  }

  return (
    <main className="app-shell">
      <TopBar
        computerGroups={computerGroups}
        selectedComputer={selectedComputer}
        selectedComputerId={selectedComputerId}
        saving={saving}
        canSave={Boolean(selectedFile && dirty)}
        onComputerSelect={requestComputerSwitch}
        onSave={handleSave}
        onOpenRepl={() => setReplOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {connectionLost ? (
        <div className="connection-lost-banner" role="alert">
          <div>
            <strong>Connection to Minecraft lost</strong>
            <span>{reconnectError || "The editor lost its connection to the Minecraft client. Your open files and unsaved changes are still here."}</span>
          </div>
          <button disabled={reconnecting} onClick={() => void retryConnection()} type="button">
            {reconnecting ? "Reconnecting…" : "Reconnect"}
          </button>
        </div>
      ) : null}

      {gamePaused ? (
        <div className="game-paused-banner" role="status">
          <div>
            <strong>Minecraft is paused</strong>
            <span>Unpause the game to make changes. Open to LAN to keep the world running while paused.</span>
          </div>
        </div>
      ) : null}

      {actionError ? (
        <div className="action-error-banner" role="alert">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError("")}>Dismiss</button>
        </div>
      ) : null}

      <div className="ide-shell">
        <WorkspacePane
          computerId={selectedComputerId}
          files={files}
          selectedFile={selectedFile}
          collapsedDirs={collapsedDirs}
          onOpen={openFile}
          onToggleDir={toggleDir}
          onMove={handleMove}
          onRename={handleRename}
          onDelete={handleDelete}
          onDeleteImmediately={async (path) => performDelete(path)}
          onCreateFile={handleNewFile}
          onCreateDirectory={handleNewFolder}
          renameRequest={renameRequest}
          onInsertPeripheral={insertPeripheralWrap}
          onNewFile={handleNewFile}
          onNewFolder={handleNewFolder}
        />

        <section className="editor-pane">
          <EditorTabs
            paths={openTabs}
            selectedPath={selectedFile}
            buffers={buffers}
            onOpen={openFile}
            onClose={requestCloseTab}
            onReorder={handleTabReorder}
          />
          <EditorPane
            filePath={selectedFile}
            content={editorValue}
            readOnly={selectedFileReadOnly}
            highlightUnsupportedCharacters={
              editorSettings.highlightUnsupportedCharacters
            }
            onChange={(content) => {
              const changedPath = editorRef.current?.getModel()?.uri.path ?? workspaceRef.current.selectedFile;
              if (!changedPath || workspaceRef.current.files.find((file) => file.path === changedPath)?.readOnly) return;
              const currentBuffer = workspaceRef.current.buffers[changedPath];
              if (currentBuffer && !currentBuffer.dirty && currentBuffer.content === content) return;
              if (changedPath === workspaceRef.current.selectedFile) setEditorValue(content);
              setBuffers((prev) => {
                const next = {
                  ...prev,
                  [changedPath]: { content, dirty: true },
                };
                return next;
              });
              luaLanguageService.changeDocument(changedPath, content);
            }}
            beforeMount={setupMonacoTheme}
            onMount={handleEditorMount}
            wrapperRef={editorWrapRef}
            onDropFile={handleEditorDrop}
          />
        </section>
      </div>
      {closePromptPath ? (
        <CloseFileDialog
          path={closePromptPath}
          onSave={async () => {
            const path = closePromptPath;
            setClosePromptPath(null);
            await performCloseTab(path, "save");
          }}
          onDiscard={async () => {
            const path = closePromptPath;
            setClosePromptPath(null);
            await performCloseTab(path, "discard");
          }}
          onCancel={() => setClosePromptPath(null)}
        />
      ) : null}
      {deletePrompt ? (
        <DeletePathDialog
          path={deletePrompt.path}
          kind={deletePrompt.kind}
          onDelete={async () => {
            const { path } = deletePrompt;
            setDeletePrompt(null);
            await performDelete(path);
          }}
          onCancel={() => setDeletePrompt(null)}
        />
      ) : null}
      {settingsOpen ? (
        <SettingsDialog
          settings={editorSettings}
          onChange={setEditorSettings}
          onClose={() => setSettingsOpen(false)}
        />
      ) : null}
      {replOpen && selectedComputer ? (
        <ReplPane computerId={selectedComputer.id} label={selectedComputer.label} onClose={() => setReplOpen(false)} />
      ) : null}
      {pendingComputerId ? (
        <SwitchComputerDialog
          onSaveAndSwitch={async () => {
            const target = pendingComputerId;
            await saveAllDirtyBuffers();
            setPendingComputerId(null);
            await switchComputer(target);
          }}
          onDiscardAndSwitch={async () => {
            const target = pendingComputerId;
            setPendingComputerId(null);
            await switchComputer(target);
          }}
          onCancel={() => setPendingComputerId(null)}
        />
      ) : null}
    </main>
  );
}

function uniqueComputers(groups: ComputerGroup[]): Computer[] {
  const result = new Map<string, Computer>();
  function visit(group: ComputerGroup) {
    for (const computer of group.computers ?? []) result.set(computer.id, computer);
    for (const child of group.groups ?? []) visit(child);
  }
  for (const group of groups) visit(group);
  return [...result.values()];
}
