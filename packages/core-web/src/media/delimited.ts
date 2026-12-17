// limit zahrnuje hlavicku, aby nahled nemusel cist cely soubor
export function readDelimited(text: string, separator: string, limit: number): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  for (let i = text.startsWith("\uFEFF") ? 1 : 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') {
        value += '"';
        i++;
      } else if (quoted) {
        const next = text[i + 1];
        if (next !== undefined && next !== separator && next !== "\r" && next !== "\n") return [];
        quoted = false;
      } else if (!value) quoted = true;
      else return [];
    } else if (!quoted && (char === "\r" || char === "\n")) {
      row.push(value);
      rows.push(row);
      if (rows.length === limit) return rows;
      row = [];
      value = "";
      if (char === "\r" && text[i + 1] === "\n") i++;
    } else if (!quoted && char === separator) {
      row.push(value);
      value = "";
    } else value += char;
  }
  if (quoted) return [];
  if (row.length || value) rows.push([...row, value]);
  return rows;
}

export function previewTable(text: string, spreadsheet: boolean) {
  for (const separator of spreadsheet ? ["\t"] : [";", "\t", ","]) {
    const [head, ...rows] = readDelimited(text, separator, 102);
    if (!head || head.length < 2 || head.length > 8 || !rows.length || rows.length > 100) continue;
    if (
      !head.every((cell) => cell.trim()) ||
      new Set(head).size !== head.length ||
      !rows.every((row) => row.length === head.length)
    )
      continue;
    return { head, rows: rows.map((values, index) => ({ id: String(index), values })) };
  }
  return null;
}
