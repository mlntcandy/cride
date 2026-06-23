export type ConnectionState = "disconnected" | "connecting" | "connected";

export type WorkspaceFile = {
  path: string;
  content: string;
  kind: "file" | "dir";
  readOnly?: boolean;
  mountRoot?: boolean;
};

export type Computer = {
  id: string;
  label: string;
  kind: "computer" | "pocket" | "turtle";
  advanced: boolean;
  online: boolean;
  revision: number;
};

export type ComputerGroup = {
  id: string;
  label: string;
  computers?: Computer[];
  groups?: ComputerGroup[];
  emptyMessage?: string;
};

export type ComputerCatalog = {
  groups: ComputerGroup[];
};

export type FileBuffer = {
  content: string;
  dirty: boolean;
};

export type TerminalEntry = {
  ts: number;
  text: string;
};
