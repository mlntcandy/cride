import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { FileBuffer, WorkspaceFile } from "../types";

export type WorkspaceSessionState = {
  files: WorkspaceFile[];
  buffers: Record<string, FileBuffer>;
  openTabs: string[];
  selectedFile: string | null;
  editorValue: string;
};

const initialState: WorkspaceSessionState = {
  files: [],
  buffers: {},
  openTabs: [],
  selectedFile: null,
  editorValue: "",
};

export function useWorkspaceSession() {
  const [state, setState] = useState(initialState);
  const stateRef = useRef(state);

  function update(updateState: SetStateAction<WorkspaceSessionState>) {
    const next = typeof updateState === "function"
      ? updateState(stateRef.current)
      : updateState;
    stateRef.current = next;
    setState(next);
  }

  function fieldSetter<K extends keyof WorkspaceSessionState>(key: K) {
    return ((value: SetStateAction<WorkspaceSessionState[K]>) => {
      update((current) => ({
        ...current,
        [key]: typeof value === "function"
          ? (value as (previous: WorkspaceSessionState[K]) => WorkspaceSessionState[K])(current[key])
          : value,
      }));
    }) as Dispatch<SetStateAction<WorkspaceSessionState[K]>>;
  }

  return {
    state,
    stateRef,
    update,
    setFiles: fieldSetter("files"),
    setBuffers: fieldSetter("buffers"),
    setOpenTabs: fieldSetter("openTabs"),
    setSelectedFile: fieldSetter("selectedFile"),
    setEditorValue: fieldSetter("editorValue"),
  };
}
