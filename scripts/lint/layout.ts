import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, writeFileSync } from "node:fs";

import postcss from "postcss";
import ts from "typescript";

// vkladame jen prazdne radky mezi uzly, nikdy neuvnitr sablon nebo komentaru
function scriptGaps(path, text) {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest);
  if (file.parseDiagnostics.length) throw new Error(`Invalid syntax: ${path}`);
  const gaps = [];
  const line = (offset) => file.getLineAndCharacterOfPosition(offset).line;
  function standalone(node) {
    if (ts.isFunctionDeclaration(node)) return !!node.body;
    if (ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node)) return true;
    if (line(node.getStart(file)) === line(node.end)) return false;
    if (ts.isTypeAliasDeclaration(node) || ts.isEnumDeclaration(node)) return true;
    if (!ts.isVariableStatement(node)) return false;
    const value = node.declarationList.declarations[0]?.initializer;
    return value && (ts.isArrowFunction(value) || ts.isFunctionExpression(value));
  }

  const statements = file.statements;
  for (let index = 1; index < statements.length; index++) {
    const prev = statements[index - 1];
    const next = statements[index];
    if (!standalone(prev) && !standalone(next)) continue;
    // pretizeni a implementace tvori jeden celek
    if (ts.isFunctionDeclaration(prev) && !prev.body && ts.isFunctionDeclaration(next)) continue;
    const comment = ts.getLeadingCommentRanges(text, next.pos)?.[0];
    const start = line(comment?.pos ?? next.getStart(file));
    const trailing = ts.getTrailingCommentRanges(text, prev.end)?.at(-1);
    if (start === line(trailing?.end ?? prev.end) + 1) gaps.push(start);
  }
  return gaps;
}

function cssGaps(path, text) {
  const gaps = [];
  const root = postcss.parse(text, { from: path });
  root.walk((node) => {
    if (node.type !== "rule" && !(node.type === "atrule" && node.nodes)) return;
    if (node.parent.name?.endsWith("keyframes")) return;
    let first = node;
    while (
      first.prev()?.type === "comment" &&
      first.prev().source.end.line + 1 === first.source.start.line &&
      first.prev().prev()?.source.end.line !== first.prev().source.start.line
    ) {
      first = first.prev();
    }
    const previous = first.prev();
    if (previous && previous.source.end.line + 1 === first.source.start.line)
      gaps.push(first.source.start.line - 1);
  });
  return gaps;
}

const write = process.argv.includes("--write");
const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z"], {
  encoding: "utf8",
}).split("\0");
let changed = 0;
for (const path of new Set(files)) {
  if (
    !/\.(?:[cm]?[jt]sx?|css)$/.test(path) ||
    path.startsWith("packages/api-client/src/") ||
    // schvalena predloha ma pevny otisk, bezne kontroly Biome zustavaji zapnute
    path === "packages/core-web/src/ui/styles/tokens.css" ||
    !lstatSync(path, { throwIfNoEntry: false })?.isFile()
  )
    continue;
  const text = readFileSync(path, "utf8");
  const gaps = path.endsWith(".css") ? cssGaps(path, text) : scriptGaps(path, text);
  if (!gaps.length) continue;
  changed++;
  if (!write) {
    if (changed <= 12) console.error(`${path}:${gaps[0] + 1}  Chybí prázdný řádek.`);
    continue;
  }
  const lines = text.split("\n");
  for (const index of gaps) lines[index] = (text.includes("\r\n") ? "\r\n" : "\n") + lines[index];
  writeFileSync(path, lines.join("\n"));
}
if (changed) {
  console.log(`Rozestupy  ${changed} souborů${write ? "" : " · spusť pnpm format"}`);
  if (!write) process.exitCode = 1;
}
