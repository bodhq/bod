export function downloadText(filename: string, text: string, type = "text/plain;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = Array.from(filename, (char) =>
    char.charCodeAt(0) < 32 || /[\\/:*?"<>|]/.test(char) ? "-" : char,
  ).join("");
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function downloadCsv(filename: string, headings: string[], rows: (string | number)[][]) {
  const escapeCell = (value: string | number) => {
    const text =
      typeof value === "string" && (/^[=+\-@]/.test(value.trimStart()) || /^[\t\r\n]/.test(value))
        ? `'${value}`
        : String(value);
    return `"${text.replaceAll('"', '""')}"`;
  };
  downloadText(
    filename,
    `\uFEFF${[headings, ...rows].map((row) => row.map(escapeCell).join(";")).join("\r\n")}`,
    "text/csv;charset=utf-8",
  );
}
