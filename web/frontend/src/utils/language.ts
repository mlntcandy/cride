export function isLuaFile(path: string) {
  return path.toLowerCase().endsWith(".lua");
}

export function editorLanguageForPath(path: string) {
  return isLuaFile(path) ? "lua" : "plaintext";
}
