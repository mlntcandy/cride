import type { FileBuffer, WorkspaceFile } from "../types";

export function preserveDirtyBufferContents(
  files: WorkspaceFile[],
  buffers: Record<string, FileBuffer>,
) {
  return files.map((file) => {
    const buffer = buffers[file.path];
    return file.kind === "file" && buffer?.dirty
      ? { ...file, content: buffer.content }
      : file;
  });
}

export function reconcileDirectory(
  files: WorkspaceFile[],
  directory: string,
  entries: WorkspaceFile[],
) {
  const prefix = directory === "/" ? "/" : `${directory}/`;
  const isDirectChild = (path: string) => {
    if (path === directory) return false;
    if (!path.startsWith(prefix)) return false;
    return !path.slice(prefix.length).includes("/");
  };
  const nextDirectPaths = new Set(entries.map((entry) => entry.path));
  const removedRoots = files
    .filter((file) => isDirectChild(file.path) && !nextDirectPaths.has(file.path))
    .map((file) => file.path);
  const retained = files.filter((file) =>
    !entries.some((entry) => entry.path === file.path) &&
    !removedRoots.some((root) => file.path === root || file.path.startsWith(`${root}/`))
  );
  const previous = new Map(files.map((file) => [file.path, file]));
  return [
    ...retained,
    ...entries.map((entry) => {
      const existing = previous.get(entry.path);
      return existing ? { ...entry, content: existing.content } : entry;
    }),
  ];
}

export function normalizeFilesystemEventPaths(operation: string, path: string) {
  const normalize = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed || trimmed === "/") return "/";
    return `/${trimmed.replace(/^\/+|\/+$/g, "")}`;
  };
  return operation === "move" || operation === "copy"
    ? path.split(" -> ", 2).map(normalize)
    : [normalize(path)];
}
