import { Cross2Icon } from "@radix-ui/react-icons";
import { useState, type DragEvent } from "react";
import type { FileBuffer } from "../types";
import { beginFileDrag, clearFileDrag } from "../utils/dragState";

type EditorTabsProps = {
  paths: string[];
  selectedPath: string | null;
  buffers: Record<string, FileBuffer>;
  onOpen: (path: string) => Promise<void>;
  onClose: (path: string) => void;
  onReorder: (sourcePath: string, insertionIndex: number) => void;
};

export function EditorTabs({
  paths,
  selectedPath,
  buffers,
  onOpen,
  onClose,
  onReorder,
}: EditorTabsProps) {
  const [draggingPath, setDraggingPath] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    path: string;
    position: "before" | "after";
  } | null>(null);
  const [dropAtEnd, setDropAtEnd] = useState(false);

  function handleDragStart(event: DragEvent, path: string) {
    event.dataTransfer.effectAllowed = "copyMove";
    event.dataTransfer.setData("application/x-cride-tab", path);
    beginFileDrag(path);
    setDraggingPath(path);
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>, path: string) {
    if (!draggingPath || draggingPath === path) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "move";
    setDropAtEnd(false);
    const bounds = event.currentTarget.getBoundingClientRect();
    setDropIndicator({
      path,
      position: event.clientX < bounds.left + bounds.width / 2 ? "before" : "after",
    });
  }

  function handleDrop(event: DragEvent<HTMLDivElement>, path: string) {
    event.preventDefault();
    event.stopPropagation();
    const sourcePath =
      draggingPath || event.dataTransfer.getData("application/x-cride-tab");
    if (!sourcePath || sourcePath === path) {
      clearDragState();
      return;
    }
    const targetIndex = paths.indexOf(path);
    const position = dropIndicator?.path === path ? dropIndicator.position : "before";
    onReorder(sourcePath, targetIndex + (position === "after" ? 1 : 0));
    clearDragState();
  }

  function clearDragState() {
    clearFileDrag();
    setDraggingPath(null);
    setDropIndicator(null);
    setDropAtEnd(false);
  }

  return (
    <div
      className={`tabs-row${dropAtEnd ? " drop-at-end" : ""}`}
      onDragOver={(event) => {
        if (!draggingPath) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        setDropIndicator(null);
        setDropAtEnd(true);
      }}
      onDrop={(event) => {
        event.preventDefault();
        const sourcePath =
          draggingPath || event.dataTransfer.getData("application/x-cride-tab");
        if (sourcePath) onReorder(sourcePath, paths.length);
        clearDragState();
      }}
    >
      {paths.map((path) => (
        <div
          key={path}
          className={`tab-item${selectedPath === path ? " active" : ""}${draggingPath === path ? " dragging" : ""}${dropIndicator?.path === path ? ` drop-${dropIndicator.position}` : ""}`}
          draggable
          title={path}
          onDragEnd={clearDragState}
          onDragStart={(event) => handleDragStart(event, path)}
          onDragOver={(event) => handleDragOver(event, path)}
          onDrop={(event) => handleDrop(event, path)}
          onMouseDown={(event) => {
            if (event.button !== 1) return;
            event.preventDefault();
            onClose(path);
          }}
        >
          <button className="tab-label" onClick={() => void onOpen(path)} type="button">
            {path.split("/").at(-1)}
            {buffers[path]?.dirty ? <span className="tab-dirty-dot" aria-hidden="true" /> : null}
          </button>
          <button
            className="tab-close"
            onClick={() => onClose(path)}
            type="button"
            aria-label={`Close ${path}`}
          >
            <Cross2Icon />
          </button>
        </div>
      ))}
    </div>
  );
}
