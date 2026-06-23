import type * as Monaco from "monaco-editor";
import type { WorkspaceFile } from "../types";
import { LuaLsWorkerClient, type JsonRpcMessage } from "./luaLsWorkerClient";
import { editorLanguageForPath, isLuaFile } from "../utils/language";

type LspPosition = { line: number; character: number };
type LspRange = { start: LspPosition; end: LspPosition };
type LspLocation = { uri: string; range: LspRange };
type LspLocationLink = { targetUri: string; targetRange: LspRange; targetSelectionRange?: LspRange };
type LspTextEdit = { range: LspRange; newText: string };
type LspDiagnostic = { range: LspRange; severity?: number; message: string; source?: string; code?: string | number };

class LuaLanguageService {
  private monaco: typeof Monaco | null = null;
  private client: LuaLsWorkerClient | null = null;
  private ready: Promise<void> | null = null;
  private nextRequestId = 1;
  private workspace = new Map<string, string>();
  private documentVersions = new Map<string, number>();
  private openDocuments = new Map<string, { content: string; version: number }>();
  private workspaceModelPaths = new Set<string>();
  private disposables: Monaco.IDisposable[] = [];
  private openFileHandler: ((path: string, selection?: Monaco.IRange | Monaco.IPosition) => void) | null = null;
  private workspaceOperations: Promise<void> = Promise.resolve();

  start(monaco: typeof Monaco, files: WorkspaceFile[]) {
    if (this.ready) return this.ready;
    this.monaco = monaco;
    this.workspace = workspaceMap(files);
    this.syncMonacoModels(files);
    this.registerProviders(monaco);
    this.disposables.push(monaco.editor.registerEditorOpener({
      openCodeEditor: (_source, resource, selection) => {
        if (!this.workspace.has(resource.path) || !this.openFileHandler) return false;
        this.openFileHandler(resource.path, selection);
        return true;
      },
    }));
    this.ready = this.initialize();
    this.ready.catch((error: unknown) => console.error("LuaLS failed to initialize.", error));
    return this.ready;
  }

  setOpenFileHandler(handler: (path: string, selection?: Monaco.IRange | Monaco.IPosition) => void) {
    this.openFileHandler = handler;
    return () => {
      if (this.openFileHandler === handler) this.openFileHandler = null;
    };
  }

  replaceWorkspace(files: WorkspaceFile[]) {
    this.workspaceOperations = this.workspaceOperations
      .catch(() => undefined)
      .then(() => this.applyWorkspace(files));
    return this.workspaceOperations;
  }

  dispose() {
    this.openFileHandler = null;
    for (const disposable of this.disposables.splice(0)) disposable.dispose();
    this.client?.dispose();
    this.client = null;
    this.ready = null;
    this.workspace.clear();
    this.openDocuments.clear();
    this.documentVersions.clear();
  }

  private async applyWorkspace(files: WorkspaceFile[]) {
    const previous = this.workspace;
    const nextWorkspace = workspaceMap(files);
    this.workspace = nextWorkspace;
    this.syncMonacoModels(files);
    if (!this.ready) {
      this.openDocuments.clear();
      this.documentVersions = new Map([...nextWorkspace.keys()].map((path) => [path, 1]));
      return;
    }
    await this.ready;
    const client = this.requireClient();
    for (const path of previous.keys()) {
      if (nextWorkspace.has(path)) continue;
      await client.removeFile(toRuntimePath(path));
      await this.notify("textDocument/didClose", { textDocument: { uri: toUri(path) } });
      this.openDocuments.delete(path);
      this.documentVersions.delete(path);
    }
    for (const [path, content] of nextWorkspace) {
      const previousContent = previous.get(path);
      if (previousContent === content) continue;
      await client.updateFile(toRuntimePath(path), content);
      if (previousContent === undefined) {
        const version = 1;
        this.documentVersions.set(path, version);
        this.openDocuments.set(path, { content, version });
        await this.notify("textDocument/didOpen", {
          textDocument: { uri: toUri(path), languageId: "lua", version, text: content },
        });
      } else {
        const version = (this.documentVersions.get(path) ?? 1) + 1;
        this.documentVersions.set(path, version);
        this.openDocuments.set(path, { content, version });
        await this.notify("textDocument/didChange", {
          textDocument: { uri: toUri(path), version },
          contentChanges: [{ text: content }],
        });
      }
    }
  }

  async openDocument(path: string, content: string) {
    const monaco = this.monaco;
    const model = monaco?.editor.getModel(monaco.Uri.parse(path));
    if (model && model.getValue() !== content) model.setValue(content);
    if (!isLuaFile(path)) return;

    const wasInWorkspace = this.workspace.has(path);
    const previousContent = this.workspace.get(path);
    this.workspace.set(path, content);

    if (this.openDocuments.has(path) && previousContent === content) return;
    if (!this.ready) {
      this.openDocuments.set(path, { content, version: this.documentVersions.get(path) ?? 1 });
      return;
    }

    await this.ready;
    if (wasInWorkspace) {
      const version = (this.documentVersions.get(path) ?? 1) + 1;
      this.documentVersions.set(path, version);
      this.openDocuments.set(path, { content, version });
      if (previousContent !== content) {
        await this.notify("textDocument/didChange", {
          textDocument: { uri: toUri(path), version },
          contentChanges: [{ text: content }],
        });
      }
      return;
    }

    const version = this.documentVersions.get(path) ?? 1;
    this.documentVersions.set(path, version);
    this.openDocuments.set(path, { content, version });
    await this.notify("textDocument/didOpen", {
      textDocument: { uri: toUri(path), languageId: "lua", version, text: content },
    });
  }

  changeDocument(path: string, content: string) {
    if (!isLuaFile(path)) return;
    const version = (this.documentVersions.get(path) ?? 0) + 1;
    this.documentVersions.set(path, version);
    this.workspace.set(path, content);
    this.openDocuments.set(path, { content, version });
    void this.changeDocumentAfterReady(path, content, version);
  }

  async saveDocument(path: string, content: string) {
    if (!isLuaFile(path)) return;
    if (!this.ready) return;
    await this.ready;

    // didOpen/didChange keep the live document current, but LuaLS also has a
    // virtual filesystem used for workspace indexing. Refresh that snapshot on
    // save, then explicitly prompt LuaLS to recompute save-time state.
    await this.requireClient().updateFile(toRuntimePath(path), content);
    await this.notify("textDocument/didSave", {
      textDocument: { uri: toUri(path) },
      text: content,
    });
  }

  async closeDocument(path: string) {
    if (!isLuaFile(path)) return;
    this.openDocuments.delete(path);
  }

  private async initialize() {
    const worker = new Worker("/luals/luals-worker.js", { type: "module", name: "cride-luals" });
    const client = new LuaLsWorkerClient(worker);
    this.client = client;
    client.onMessage((message) => void this.onMessage(message));
    try {
      await client.init();

      const response = await this.request("initialize", {
      processId: null,
      clientInfo: { name: "CRIDE", version: "0.1.0" },
      rootUri: "file:///workspace",
      workspaceFolders: [{ uri: "file:///workspace", name: "computer" }],
      capabilities: {
        workspace: { configuration: true, workspaceFolders: true },
        textDocument: {
          completion: { completionItem: { snippetSupport: true, documentationFormat: ["markdown", "plaintext"] } },
          hover: { contentFormat: ["markdown", "plaintext"] },
          definition: { linkSupport: true },
          semanticTokens: { requests: { full: true }, tokenTypes: [], tokenModifiers: [], formats: ["relative"] },
          publishDiagnostics: { relatedInformation: true },
          rename: { prepareSupport: false },
        },
      },
      });
      await this.notify("initialized", {});
      await this.waitForServerReady();

      for (const [path, content] of this.workspace) {
        this.documentVersions.set(path, 1);
        this.openDocuments.set(path, { content, version: 1 });
        await client.send({
          jsonrpc: "2.0",
          method: "textDocument/didOpen",
          params: { textDocument: { uri: toUri(path), languageId: "lua", version: 1, text: content } },
        });
      }

      const capabilities = (response.result as { capabilities?: { semanticTokensProvider?: { legend?: Monaco.languages.SemanticTokensLegend } } } | undefined)?.capabilities;
      const legend = capabilities?.semanticTokensProvider?.legend;
      if (legend && this.monaco) this.registerSemanticTokens(this.monaco, legend);
    } catch (error) {
      client.dispose();
      if (this.client === client) this.client = null;
      throw error;
    }

  }

  private registerProviders(monaco: typeof Monaco) {
    this.disposables.push(
      monaco.languages.registerHoverProvider("lua", {
        provideHover: async (model, position) => {
          const result = await this.requestResult<unknown>("textDocument/hover", documentPosition(model, position));
          if (!result) return null;
          const hover = result as { contents: unknown; range?: LspRange };
          return { contents: markdownContents(hover.contents), range: hover.range ? fromRange(monaco, hover.range) : undefined };
        },
      }),
      monaco.languages.registerCompletionItemProvider("lua", {
        triggerCharacters: [".", ":", "'", '"', "/", "@", "#", "*"],
        provideCompletionItems: async (model, position, context) => {
          const result = await this.requestResult<unknown>("textDocument/completion", {
            ...documentPosition(model, position),
            // Monaco uses 0/1/2 while LSP CompletionTriggerKind uses 1/2/3.
            context: { triggerKind: context.triggerKind + 1, triggerCharacter: context.triggerCharacter },
          });
          const items = Array.isArray(result) ? result : ((result as { items?: unknown[] } | null)?.items ?? []);
          return { suggestions: items.map((item) => completionItem(monaco, model, item as Record<string, unknown>, position)) };
        },
      }),
      monaco.languages.registerDefinitionProvider("lua", {
        provideDefinition: async (model, position) => locations(monaco, await this.requestResult("textDocument/definition", documentPosition(model, position))),
      }),
      monaco.languages.registerReferenceProvider("lua", {
        provideReferences: async (model, position, context) => locations(monaco, await this.requestResult("textDocument/references", { ...documentPosition(model, position), context })),
      }),
      monaco.languages.registerRenameProvider("lua", {
        provideRenameEdits: async (model, position, newName) => {
          const result = await this.requestResult<{ changes?: Record<string, LspTextEdit[]> }>("textDocument/rename", { ...documentPosition(model, position), newName });
          return {
            edits: Object.entries(result?.changes ?? {}).flatMap(([uri, edits]) => edits.map((edit) => ({ resource: lspUriToMonacoUri(monaco, uri), textEdit: { range: fromRange(monaco, edit.range), text: edit.newText }, versionId: undefined }))),
          };
        },
        resolveRenameLocation: (model, position) => ({ range: model.getWordAtPosition(position) ? new monaco.Range(position.lineNumber, model.getWordAtPosition(position)!.startColumn, position.lineNumber, model.getWordAtPosition(position)!.endColumn) : new monaco.Range(position.lineNumber, position.column, position.lineNumber, position.column), text: model.getWordAtPosition(position)?.word ?? "" }),
      }),
    );
  }

  private registerSemanticTokens(monaco: typeof Monaco, legend: Monaco.languages.SemanticTokensLegend) {
    this.disposables.push(monaco.languages.registerDocumentSemanticTokensProvider("lua", {
      getLegend: () => legend,
      provideDocumentSemanticTokens: async (model) => {
        const result = await this.requestResult<{ data?: number[] }>("textDocument/semanticTokens/full", { textDocument: { uri: modelUri(model) } });
        return { data: new Uint32Array(result?.data ?? []) };
      },
      releaseDocumentSemanticTokens: () => undefined,
    }));
  }

  private async changeDocumentAfterReady(path: string, content: string, version: number) {
    if (!this.ready) return;
    await this.ready;
    if (this.openDocuments.get(path)?.version !== version) return;
    await this.notify("textDocument/didChange", {
      textDocument: { uri: toUri(path), version },
      contentChanges: [{ text: content }],
    });
  }

  private async onMessage(message: JsonRpcMessage) {
    if (message.method === "textDocument/publishDiagnostics") {
      const params = message.params as { uri: string; diagnostics?: LspDiagnostic[] | Record<string, LspDiagnostic> };
      this.publishDiagnostics(params);
      return;
    }
    if (message.method && message.id != null) {
      let result: unknown = null;
      if (message.method === "workspace/configuration") {
        const items = (message.params as { items?: Array<{ section?: string }> })?.items ?? [];
        result = items.map((item) => defaultConfigurationValue(item.section));
      } else if (message.method === "workspace/workspaceFolders") {
        result = [{ uri: "file:///workspace", name: "computer" }];
      }
      await this.requireClient().send({ jsonrpc: "2.0", id: message.id, result });
    }
  }

  private publishDiagnostics(params: { uri: string; diagnostics?: LspDiagnostic[] | Record<string, LspDiagnostic> }) {
    const monaco = this.monaco;
    if (!monaco) return;
    const model = monaco.editor.getModel(monaco.Uri.parse(params.uri)) ?? monaco.editor.getModels().find((candidate) => modelUri(candidate) === params.uri);
    if (!model) return;
    // Empty Lua arrays cross the Wasmoon boundary as {}, so normalize both
    // representations. Passing [] to Monaco is what clears stale markers.
    const diagnostics = Array.isArray(params.diagnostics)
      ? params.diagnostics
      : Object.values(params.diagnostics ?? {});
    monaco.editor.setModelMarkers(model, "luals", diagnostics.map((diagnostic) => ({
      ...rangeFields(diagnostic.range),
      severity: [0, monaco.MarkerSeverity.Error, monaco.MarkerSeverity.Warning, monaco.MarkerSeverity.Info, monaco.MarkerSeverity.Hint][diagnostic.severity ?? 1],
      message: diagnostic.message,
      source: diagnostic.source,
      code: diagnostic.code == null ? undefined : String(diagnostic.code),
    })));
  }

  private request(method: string, params: unknown): Promise<JsonRpcMessage> {
    const id = this.nextRequestId++;
    return this.requireClient().request({ jsonrpc: "2.0", id, method, params });
  }

  private async requestResult<T>(method: string, params: unknown): Promise<T | null> {
    if (!this.ready) return null;
    try {
      await this.ready;
      const response = await this.request(method, params);
      if (response.error) throw new Error(`${response.error.code}: ${response.error.message}`);
      return (response.result as T | null) ?? null;
    } catch (error) {
      console.warn(`LuaLS request '${method}' failed.`, error);
      return null;
    }
  }

  private async notify(method: string, params: unknown) {
    await this.requireClient().send({ jsonrpc: "2.0", method, params });
  }

  private requireClient() {
    if (!this.client) throw new Error("LuaLS worker is not initialized");
    return this.client;
  }

  private async waitForServerReady() {
    const timeoutAt = Date.now() + 10_000;
    while (Date.now() < timeoutAt) {
      const status = await this.requireClient().status() as {
        clientReady?: boolean;
        workspaceReady?: boolean;
      };
      if (status.clientReady && status.workspaceReady) return;
      await delay(25);
    }
    throw new Error("LuaLS did not finish loading configuration and builtin metadata");
  }

  private syncMonacoModels(files: WorkspaceFile[]) {
    const monaco = this.monaco;
    if (!monaco) return;
    const nextPaths = new Set(files.filter((file) => file.kind === "file").map((file) => file.path));
    for (const path of this.workspaceModelPaths) {
      if (!nextPaths.has(path)) monaco.editor.getModel(monaco.Uri.parse(path))?.dispose();
    }
    for (const file of files) {
      if (file.kind !== "file") continue;
      const uri = monaco.Uri.parse(file.path);
      const model = monaco.editor.getModel(uri);
      if (model) {
        if (model.getValue() !== file.content) model.setValue(file.content);
        monaco.editor.setModelLanguage(model, editorLanguageForPath(file.path));
      } else {
        monaco.editor.createModel(file.content, editorLanguageForPath(file.path), uri);
      }
    }
    this.workspaceModelPaths = nextPaths;
  }
}

function defaultConfigurationValue(section?: string): unknown {
  switch (section) {
    case "Lua":
      return {
        runtime: {
          version: "Lua 5.2",
          builtin: { os: "disable" },
        },
        workspace: {
          library: ["/libraries/cc-tweaked"],
          checkThirdParty: false,
        },
      };
    case "files.associations":
    case "files.exclude":
      return {};
    case "editor.semanticHighlighting.enabled":
      return true;
    case "editor.acceptSuggestionOnEnter":
      return "on";
    default:
      return null;
  }
}

function delay(milliseconds: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, milliseconds));
}

export const luaLanguageService = new LuaLanguageService();

function workspaceMap(files: WorkspaceFile[]) {
  return new Map(
    files
      .filter((file) => file.kind === "file" && isLuaFile(file.path))
      .map((file) => [file.path, file.content]),
  );
}

function toRuntimePath(path: string) { return `/workspace${path.startsWith("/") ? path : `/${path}`}`; }
function toUri(path: string) { return `file://${toRuntimePath(path)}`; }
function modelUri(model: Monaco.editor.ITextModel) { return toUri(model.uri.path); }
function toPosition(position: Monaco.Position): LspPosition { return { line: position.lineNumber - 1, character: position.column - 1 }; }
function documentPosition(model: Monaco.editor.ITextModel, position: Monaco.Position) { return { textDocument: { uri: modelUri(model) }, position: toPosition(position) }; }
function rangeFields(range: LspRange) { return { startLineNumber: range.start.line + 1, startColumn: range.start.character + 1, endLineNumber: range.end.line + 1, endColumn: range.end.character + 1 }; }
function fromRange(monaco: typeof Monaco, range: LspRange) { const value = rangeFields(range); return new monaco.Range(value.startLineNumber, value.startColumn, value.endLineNumber, value.endColumn); }

function locations(monaco: typeof Monaco, result: unknown): Monaco.languages.Location[] {
  const values = result == null ? [] : Array.isArray(result) ? result : [result];
  return values.flatMap((value) => {
    const location = value as Partial<LspLocation & LspLocationLink>;
    const uri = location.uri ?? location.targetUri;
    const range = location.range ?? location.targetSelectionRange ?? location.targetRange;
    return uri && range ? [{ uri: lspUriToMonacoUri(monaco, uri), range: fromRange(monaco, range) }] : [];
  });
}

function lspUriToMonacoUri(monaco: typeof Monaco, uri: string) {
  const prefix = "file:///workspace";
  return monaco.Uri.parse(uri.startsWith(prefix) ? decodeURIComponent(uri.slice(prefix.length)) : uri);
}

function markdownContents(contents: unknown): Monaco.IMarkdownString[] {
  const values = Array.isArray(contents) ? contents : [contents];
  return values.filter(Boolean).map((value) => {
    if (typeof value === "string") return { value: replaceUnknownCcGlobal(value) };
    const item = value as { value?: string; language?: string; kind?: string };
    if (item.language) return { value: `\`\`\`${item.language}\n${item.value ?? ""}\n\`\`\`` };
    return { value: replaceUnknownCcGlobal(item.value ?? "") };
  });
}

function replaceUnknownCcGlobal(value: string) {
  return value;
}

function completionItem(
  monaco: typeof Monaco,
  model: Monaco.editor.ITextModel,
  item: Record<string, unknown>,
  position: Monaco.Position,
): Monaco.languages.CompletionItem {
  const textEdit = item.textEdit as
    | { range?: LspRange; insert?: LspRange; replace?: LspRange; newText?: string }
    | undefined;
  const explicitRange = textEdit?.range ?? textEdit?.replace ?? textEdit?.insert;
  const currentWord = model.getWordUntilPosition(position);
  const range = explicitRange
    ? fromRange(monaco, explicitRange)
    : new monaco.Range(
        position.lineNumber,
        currentWord.startColumn,
        position.lineNumber,
        position.column,
      );
  const documentation = item.documentation as string | { value?: string } | undefined;
  return {
    label: item.label as string,
    kind: Math.max(0, Number(item.kind ?? 1) - 1) as Monaco.languages.CompletionItemKind,
    detail: item.detail as string | undefined,
    documentation: typeof documentation === "string" ? documentation : documentation?.value,
    insertText: (textEdit?.newText ?? item.insertText ?? item.label) as string,
    insertTextRules: Number(item.insertTextFormat) === 2 ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet : undefined,
    range,
    sortText: item.sortText as string | undefined,
    filterText: item.filterText as string | undefined,
  };
}
