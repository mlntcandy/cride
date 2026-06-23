export type EditorSettings = {
  highlightUnsupportedCharacters: boolean;
};

export const defaultEditorSettings: EditorSettings = {
  highlightUnsupportedCharacters: true,
};

const storageKey = "cride.editorSettings";

export function loadEditorSettings(): EditorSettings {
  if (typeof window === "undefined") return defaultEditorSettings;

  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return defaultEditorSettings;
    return normalizeEditorSettings(JSON.parse(raw));
  } catch {
    return defaultEditorSettings;
  }
}

export function saveEditorSettings(settings: EditorSettings) {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(storageKey, JSON.stringify(settings));
  } catch {
    // Settings are non-critical; keep the in-memory value if storage is blocked.
  }
}

export function normalizeEditorSettings(value: unknown): EditorSettings {
  if (!value || typeof value !== "object") return defaultEditorSettings;
  const candidate = value as Partial<Record<keyof EditorSettings, unknown>>;
  return {
    highlightUnsupportedCharacters:
      typeof candidate.highlightUnsupportedCharacters === "boolean"
        ? candidate.highlightUnsupportedCharacters
        : defaultEditorSettings.highlightUnsupportedCharacters,
  };
}
