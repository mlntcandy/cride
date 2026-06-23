import Editor, { type EditorProps } from "@monaco-editor/react";
import type * as Monaco from "monaco-editor";
import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type RefObject,
} from "react";
import {
  findUnsupportedComputerCraftCharacters,
  formatCodePoint,
} from "../utils/computerCraftCharacters";
import { clearFileDrag, getDraggedFilePath } from "../utils/dragState";
import { editorLanguageForPath } from "../utils/language";

type EditorPaneProps = {
  filePath: string | null;
  content: string;
  readOnly: boolean;
  onChange: (value: string) => void;
  beforeMount: NonNullable<EditorProps["beforeMount"]>;
  onMount: NonNullable<EditorProps["onMount"]>;
  wrapperRef: RefObject<HTMLDivElement>;
  onDropFile: (path: string) => Promise<void>;
};

export function EditorPane({
  filePath,
  content,
  readOnly,
  onChange,
  beforeMount,
  onMount,
  wrapperRef,
  onDropFile,
}: EditorPaneProps) {
  const [dropActive, setDropActive] = useState(false);
  const unsupportedCharactersCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => () => {
    unsupportedCharactersCleanupRef.current?.();
    unsupportedCharactersCleanupRef.current = null;
  }, []);

  function draggedFilePath(event: DragEvent) {
    return (
      event.dataTransfer.getData("application/x-cride-file") ||
      event.dataTransfer.getData("application/x-cride-tab") ||
      getDraggedFilePath() ||
      ""
    );
  }

  function acceptsFileDrop(event: DragEvent) {
    return (
      event.dataTransfer.types.includes("application/x-cride-file") ||
      event.dataTransfer.types.includes("application/x-cride-tab") ||
      getDraggedFilePath() !== null
    );
  }

  function handleEditorMount(
    editor: Parameters<NonNullable<EditorProps["onMount"]>>[0],
    monaco: Parameters<NonNullable<EditorProps["onMount"]>>[1],
  ) {
    unsupportedCharactersCleanupRef.current?.();
    unsupportedCharactersCleanupRef.current = highlightUnsupportedCharacters(
      editor,
      monaco,
    );
    onMount(editor, monaco);
  }

  return (
    <div
      className={`editor-wrap${dropActive ? " file-drop-target" : ""}`}
      ref={wrapperRef}
      onDragLeave={(event) => {
        const nextTarget = event.relatedTarget;
        if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) {
          setDropActive(false);
        }
      }}
      onDragOverCapture={(event) => {
        if (!acceptsFileDrop(event)) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = "copy";
        setDropActive(true);
      }}
      onDropCapture={(event) => {
        if (!acceptsFileDrop(event)) return;
        event.preventDefault();
        event.stopPropagation();
        setDropActive(false);
        const path = draggedFilePath(event);
        clearFileDrag();
        if (path) void onDropFile(path);
      }}
    >
      {filePath ? (
        <Editor
          height="100%"
          language={editorLanguageForPath(filePath)}
          value={content}
          path={filePath}
          beforeMount={beforeMount}
          onMount={handleEditorMount}
          onChange={(value) => onChange(value ?? "")}
          options={{
            readOnly,
            domReadOnly: readOnly,
            minimap: { enabled: false },
            fontFamily: "Geist Mono, monospace",
            fontSize: 14,
            lineHeight: 22,
            lineNumbersMinChars: 3,
            lineDecorationsWidth: 18,
            padding: { top: 8, bottom: 8 },
            tabSize: 2,
            smoothScrolling: true,
            cursorBlinking: "smooth",
            cursorSmoothCaretAnimation: "on",
            renderLineHighlight: "gutter",
            roundedSelection: false,
            overviewRulerBorder: false,
            hideCursorInOverviewRuler: true,
            bracketPairColorization: { enabled: true },
            guides: { bracketPairs: "active", indentation: true },
            scrollBeyondLastLine: false,
            automaticLayout: true,
            fixedOverflowWidgets: true,
            quickSuggestions: { other: true, comments: false, strings: false },
            suggestOnTriggerCharacters: true,
          }}
          theme="cride-dark"
        />
      ) : (
        <div className="editor-empty" role="status" aria-live="polite">
          No file opened
        </div>
      )}
    </div>
  );
}

function highlightUnsupportedCharacters(
  editor: Monaco.editor.IStandaloneCodeEditor,
  monaco: typeof Monaco,
) {
  const decorations = editor.createDecorationsCollection();
  let contentListener: Monaco.IDisposable | null = null;

  const update = () => {
    const model = editor.getModel();
    if (!model) {
      decorations.clear();
      return;
    }

    decorations.set(
      findUnsupportedComputerCraftCharacters(model.getLinesContent()).map(
        (unsupported) => ({
          range: new monaco.Range(
            unsupported.lineNumber,
            unsupported.startColumn,
            unsupported.lineNumber,
            unsupported.endColumn,
          ),
          options: {
            inlineClassName: "cc-unsupported-character",
            hoverMessage: {
              value: `ComputerCraft cannot enter or display ${formatCodePoint(unsupported.codePoint)} (${JSON.stringify(unsupported.character)}). Use ASCII, or a byte escape for one of CC's 256 terminal glyphs.`,
            },
          },
        }),
      ),
    );
  };

  const bindModel = () => {
    contentListener?.dispose();
    contentListener = editor.getModel()?.onDidChangeContent(update) ?? null;
    update();
  };

  const modelListener = editor.onDidChangeModel(bindModel);
  bindModel();

  return () => {
    contentListener?.dispose();
    modelListener.dispose();
    decorations.clear();
  };
}
