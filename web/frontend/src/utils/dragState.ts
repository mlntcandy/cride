let draggedFilePath: string | null = null;

export function beginFileDrag(path: string) {
  draggedFilePath = path;
}

export function clearFileDrag() {
  draggedFilePath = null;
}

export function getDraggedFilePath() {
  return draggedFilePath;
}
