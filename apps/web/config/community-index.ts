import { lstat, readdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";

import {
  type CommunityIndex,
  communityIndex,
} from "../src/application/module-library/community-index.ts";

const directory = resolve(import.meta.dirname, "../src/application/module-library");
const destination = resolve(directory, "community.json");
const modules = await readdir(resolve(import.meta.dirname, "../../../modules"));

async function read(path: string) {
  const info = await lstat(path);
  if (!info.isFile() || info.size > 8 * 1024 * 1024)
    throw new Error("Přehled musí být běžný soubor do 8 MiB.");
  const data = await readFile(path, "utf8");
  const index = communityIndex(JSON.parse(data), modules);
  if (data !== `${JSON.stringify(index, null, 2)}\n`)
    throw new Error("Přehled nemá očekávaný zápis JSON.");
  return index;
}

function checkHistory(current: CommunityIndex, next: CommunityIndex) {
  const releases = new Map(next.releases.map((item) => [`${item.id}@${item.version}`, item]));
  for (const item of current.releases) {
    const incoming = releases.get(`${item.id}@${item.version}`);
    if (
      !incoming ||
      (item.status === "withdrawn" && incoming.status !== item.status) ||
      !isDeepStrictEqual({ ...item, status: incoming.status }, incoming)
    ) {
      throw new Error("Nelze odstranit vydání, změnit jeho obsah ani obnovit staženou verzi.");
    }
  }
}

const [source, option, ...extra] = process.argv.slice(2);
if (
  extra.length ||
  (option !== undefined && (!source || !["--write", "--preview"].includes(option))) ||
  source?.startsWith("--")
)
  throw new Error("Použití: pnpm catalog:check [soubor [--preview|--write]]");
const current = await read(destination);
if (source) {
  const next = await read(resolve(source));
  if (option) checkHistory(current, next);
  if (option === "--preview") {
    const known = new Map(
      current.releases.map((item) => [`${item.id}@${item.version}`, item.status]),
    );
    console.log(`Původní revize ${current.revision}, nová revize ${next.revision}.`);
    for (const item of next.releases) {
      const key = `${item.id}@${item.version}`;
      if (known.get(key) !== item.status)
        console.log(
          `${key} (${item.publisher}) ${item.status === "listed" ? "zařazeno" : "staženo z nabídky"}`,
        );
    }
  } else if (option === "--write") {
    await writeFile(destination, `${JSON.stringify(next, null, 2)}\n`);
  } else if (!isDeepStrictEqual(current, next))
    throw new Error("Revize katalogu se liší od zdroje.");
}
