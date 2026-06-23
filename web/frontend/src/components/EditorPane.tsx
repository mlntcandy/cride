import Editor, { type EditorProps } from "@monaco-editor/react";
import { useState, type DragEvent, type RefObject } from "react";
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
          onMount={onMount}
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
