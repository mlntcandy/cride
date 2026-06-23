export type UnsupportedComputerCraftCharacter = {
  character: string;
  codePoint: number;
  lineNumber: number;
  startColumn: number;
  endColumn: number;
};

export function findUnsupportedComputerCraftCharacters(
  lines: readonly string[],
): UnsupportedComputerCraftCharacter[] {
  const unsupported: UnsupportedComputerCraftCharacter[] = [];

  lines.forEach((line, lineIndex) => {
    let column = 1;
    for (const character of line) {
      const codePoint = character.codePointAt(0) ?? 0;
      const width = character.length;
      if (!isComputerCraftSourceCharacter(codePoint)) {
        unsupported.push({
          character,
          codePoint,
          lineNumber: lineIndex + 1,
          startColumn: column,
          endColumn: column + width,
        });
      }
      column += width;
    }
  });

  return unsupported;
}

function isComputerCraftSourceCharacter(codePoint: number) {
  return codePoint === 0x09 || (codePoint >= 0x20 && codePoint <= 0x7e);
}

export function formatCodePoint(codePoint: number) {
  return `U+${codePoint.toString(16).toUpperCase().padStart(4, "0")}`;
}
